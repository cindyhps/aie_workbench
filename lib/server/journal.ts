import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import type { DocLink, JournalEntry } from "../shared/types";
import { MD_LINK } from "../shared/markdown";
import { orIfMissing, readTextOr } from "./core/files";
import { env } from "./env";

/**
 * Read-only access to the Daily Update journal: one markdown file per day in <dataDir>/journal/YYYY-MM-DD.md,
 * with optional front matter (labels, status, source, and base: the doc text's hash when /daily-update extended
 * an entry imported from the Google Doc). The files are written by the daily-update skill.
 */
export class JournalRepository {
  constructor(readonly dir = join(env.dataDir, "journal")) {}

  /** Every entry, newest first. */
  list(): JournalEntry[] {
    const files = orIfMissing(() => readdirSync(this.dir), [] as string[]);
    return files
      .filter((name) => /^\d{4}-\d{2}-\d{2}\.md$/.test(name))
      .sort()
      .reverse()
      .map((name) => this.parse(name.slice(0, 10), readTextOr(join(this.dir, name), "")));
  }

  private parse(date: string, text: string): JournalEntry {
    const { meta, body } = JournalRepository.frontMatter(text);
    return {
      date,
      labels: (meta.labels ?? "")
        .split("|")
        .map((l) => l.trim())
        .filter(Boolean),
      status: meta.status === "draft" ? "draft" : "final",
      source: meta.source ?? "manual",
      extendsDoc: Boolean(meta.base),
      body,
      refined: this.refined(date, body),
    };
  }

  /** The refined copy (written by `journal.py refine`) is shown only while its hash matches the entry text. */
  private refined(date: string, body: string): string | null {
    const text = readTextOr(join(this.dir, "refined", `${date}.md`), null);
    if (text === null) return null;
    const { meta, body: refined } = JournalRepository.frontMatter(text);
    return meta.hash === createHash("sha256").update(body).digest("hex").slice(0, 16) ? refined : null;
  }

  /** Splits "---\nkey: value\n---\nbody" into its metadata and body. */
  private static frontMatter(text: string) {
    const meta: Record<string, string> = {};
    const match = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
    const trim = (s: string) => s.replace(/^\n+|\n+$/g, "");
    if (!match) return { meta, body: trim(text) };
    for (const line of match[1].split("\n")) {
      const at = line.indexOf(":");
      if (at > 0) meta[line.slice(0, at).trim()] = line.slice(at + 1).trim();
    }
    return { meta, body: trim(match[2]) };
  }
}

/**
 * Document links written in the journal, newest first, one per document. Used to attach the right doc
 * to a Kanban card. Only document hosts are kept: calendar links, chat rooms, PR links, and file names the
 * doc import turned into links (http://content.md) are left out. Edit DOC_HOSTS to allow other sites.
 */
export class DocLinkIndex {
  static readonly DOC_HOSTS =
    /^https:\/\/(docs\.google\.com|drive\.google\.com|sites\.google\.com|[\w-]+\.gitbook\.io|github\.com|docs\.langchain\.com)\//i;

  constructor(private readonly journal: JournalRepository) {}

  list(): DocLink[] {
    const seen = new Set<string>();
    const out: DocLink[] = [];
    for (const entry of this.journal.list()) {
      for (const m of entry.body.matchAll(MD_LINK)) {
        const text = m[1].replace(/[~*_`]+/g, "").trim();
        const url = m[2].trim();
        if (!DocLinkIndex.isDocument(text, url)) continue;
        const key = DocLinkIndex.documentKey(url);
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ text, url, date: entry.date });
      }
    }
    return out;
  }

  private static isDocument(text: string, url: string) {
    return (
      this.DOC_HOSTS.test(url) &&
      !/\/pull\/\d+/.test(url) &&
      !/^https?:\/\//i.test(text) &&
      !/^#?\d+$/.test(text) &&
      text.length >= 4
    );
  }

  /** One document can be linked as /d/ID, /u/0/d/ID, /edit, /view…: the document ID is the key. */
  private static documentKey(url: string) {
    return (
      /\/d\/(?:e\/)?([\w-]{20,})/.exec(url)?.[1] ?? url.replace(/[?#].*$/, "").replace(/\/(edit|view|preview)\/?$/, "")
    );
  }
}

export const journal = new JournalRepository();
export const docLinks = new DocLinkIndex(journal);
