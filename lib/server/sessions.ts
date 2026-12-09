import { readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import type { TodaySession } from "../shared/types";
import { plainText } from "../shared/markdown";
import { FileCache } from "./core/cache";
import { orIfMissing, readSlice } from "./core/files";
import { env } from "./env";

/** A session summarised from its log: the first prompts and the last one. */
export type SessionSummary = {
  file: string;
  folder: string;
  start: string;
  end: string;
  first: string;
  last: string;
  prompts: string[];
};

/**
 * Reads Claude Code session logs (<claudeDir>/projects/<folder>/<id>.jsonl, one JSON event per line).
 * Logs can be hundreds of MB, so only the head (first prompts) and the tail (last prompt) are read, and
 * results are cached until the file changes. Read-only.
 */
export class SessionLogReader {
  /** Tool results (screenshots especially) can bury the last prompt, so the tail read grows when needed. */
  private static readonly TAILS = [512 * 1024, 4 * 1024 * 1024, 16 * 1024 * 1024];
  private static readonly HEAD = 1024 * 1024;
  private readonly tailCache = new FileCache<TodaySession | null>();
  private readonly summaryCache = new FileCache<SessionSummary | null>();

  constructor(
    private readonly root = join(env.claudeDir, "projects"),
    private readonly exclude = env.sessionExclude,
  ) {}

  /** The text of a user prompt, "/command" for a slash command, or "" for meta and tool messages. */
  static promptOf(content: unknown) {
    const text =
      typeof content === "string"
        ? content
        : Array.isArray(content)
          ? content
              .filter((c) => c?.type === "text")
              .map((c) => c.text)
              .join(" ")
          : "";
    const command = /<command-name>\/?([^<]+)<\/command-name>/.exec(text);
    if (command) return "/" + command[1].trim();
    if (!text.trim() || text.trimStart().startsWith("<") || /^This session is being continued/.test(text)) return "";
    return plainText(text).slice(0, 160);
  }

  /** Every log file with its mtime, skipping excluded folders. */
  files(): { file: string; mtime: number }[] {
    const out: { file: string; mtime: number }[] = [];
    const dirs = orIfMissing(() => readdirSync(this.root, { withFileTypes: true }), []);
    for (const dir of dirs) {
      if (!dir.isDirectory() || (this.exclude && dir.name.includes(this.exclude))) continue;
      for (const name of readdirSync(join(this.root, dir.name))) {
        if (!name.endsWith(".jsonl")) continue;
        const file = join(this.root, dir.name, name);
        out.push({ file, mtime: statSync(file).mtimeMs });
      }
    }
    return out;
  }

  /** The `limit` most recently active sessions with their last prompt, newest first. */
  recent(limit = 3): TodaySession[] {
    const out: TodaySession[] = [];
    for (const { file, mtime } of this.files().sort((a, b) => b.mtime - a.mtime)) {
      const session = this.tailCache.getOrBuildSync(file, mtime, () => this.lastPrompt(file, mtime));
      if (session) out.push(session);
      if (out.length >= limit) break;
    }
    return out.sort((a, b) => b.at.localeCompare(a.at));
  }

  /** Summaries of every session active since `since` (epoch ms). */
  since(since: number): SessionSummary[] {
    const out: SessionSummary[] = [];
    for (const { file, mtime } of this.files()) {
      if (mtime < since) continue;
      const info = this.summaryCache.getOrBuildSync(file, mtime, () => this.summarise(file, mtime));
      if (info) out.push(info);
    }
    return out;
  }

  /** User events in a chunk of log text, oldest first. Broken lines (a cut-off first line) are skipped. */
  private static userEvents(chunk: string) {
    const events: { cwd: string; timestamp: string; prompt: string }[] = [];
    for (const line of chunk.split("\n")) {
      if (!line.includes('"type":"user"')) continue;
      try {
        const d = JSON.parse(line);
        if (d.type !== "user" || d.isMeta) continue;
        events.push({
          cwd: d.cwd ?? "",
          timestamp: d.timestamp ?? "",
          prompt: SessionLogReader.promptOf(d.message?.content),
        });
      } catch {
        /* partial line at a chunk edge */
      }
    }
    return events;
  }

  private lastPrompt(file: string, mtime: number): TodaySession | null {
    const size = statSync(file).size;
    for (const tail of SessionLogReader.TAILS) {
      const events = SessionLogReader.userEvents(readSlice(file, tail, "tail"));
      const last = events.findLast((e) => e.prompt);
      if (last) {
        const folder = events.findLast((e) => e.cwd)?.cwd ?? "";
        return {
          id: basename(file, ".jsonl"),
          folder: folder.replace(homedir(), "~"),
          at: last.timestamp || new Date(mtime).toISOString(),
          prompt: last.prompt,
        };
      }
      if (tail >= size) break;
    }
    return null;
  }

  private summarise(file: string, mtime: number): SessionSummary | null {
    const head = SessionLogReader.userEvents(readSlice(file, SessionLogReader.HEAD, "head"));
    const prompts = head.map((e) => e.prompt).filter(Boolean);
    const tail = this.tailCache.getOrBuildSync(file, mtime, () => this.lastPrompt(file, mtime));
    if (!prompts.length && !tail) return null;
    const end = tail?.at || new Date(mtime).toISOString();
    const folder = head.find((e) => e.cwd)?.cwd.replace(homedir(), "~") || tail?.folder || "";
    return {
      file,
      folder,
      end,
      start: head.find((e) => e.timestamp)?.timestamp || end,
      first: prompts[0] ?? tail!.prompt,
      last: tail?.prompt ?? prompts[prompts.length - 1],
      prompts,
    };
  }
}

export const sessionLogs = new SessionLogReader();
