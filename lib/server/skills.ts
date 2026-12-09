import { createReadStream, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import type { Skill, SkillDetail } from "../shared/types";
import { FileCache } from "./core/cache";
import { orIfMissing } from "./core/files";
import { env } from "./env";
import { TREND_WEEKS, skillUsageLog } from "./skill-usage";

type Hit = { name: string; at: string };
const SKIP = (name: string) => name.startsWith(".") || name === "node_modules" || name === "__pycache__";

/**
 * The Claude Code skills in <claudeDir>/skills (read-only). A skill's category comes from the
 * skill-router map, if that skill exists; usage counts come from session logs (Skill tool calls and
 * typed /slash commands), rescanned only for log files that changed, and saved per day in SQLite
 * (skill-usage.ts) so they survive log cleanup.
 */
export class SkillCatalog {
  private static readonly SKILL_CALL = /"name":"Skill","input":\{"skill":"([^"]+)"/g;
  private static readonly SLASH = /<command-name>\/([a-z0-9:_-]+)<\/command-name>/g;
  private readonly usageCache = new FileCache<Hit[]>();

  constructor(
    readonly dir = join(env.claudeDir, "skills"),
    private readonly logs = join(env.claudeDir, "projects"),
  ) {}

  async list(): Promise<Skill[]> {
    const categories = this.routerCategories();
    const used = await this.usage();
    const saved = skillUsageLog.usage();
    const skills: Skill[] = [];
    for (const entry of orIfMissing(() => readdirSync(this.dir, { withFileTypes: true }), [])) {
      if (entry.name.startsWith(".") || !(entry.isDirectory() || entry.isSymbolicLink())) continue;
      const dir = join(this.dir, entry.name);
      let text: string;
      try {
        text = readFileSync(join(dir, "SKILL.md"), "utf8");
      } catch {
        continue;
      }
      const meta = SkillCatalog.frontMatter(text);
      const name = meta.name || entry.name;
      const tree = SkillCatalog.walk(dir);
      const u = used.get(name) ?? used.get(entry.name);
      const daily = saved.get(name) ?? saved.get(entry.name);
      skills.push({
        name,
        description: meta.description ?? "",
        category: categories.get(name) ?? categories.get(entry.name) ?? "Uncategorized",
        path: dir,
        files: tree.files,
        scripts: tree.scripts,
        lines: text.split("\n").length,
        updatedAt: new Date(tree.newest).toISOString(),
        uses: Math.max(daily?.uses ?? 0, u?.uses ?? 0),
        lastUsed: u?.last || (daily?.lastDay ? `${daily.lastDay}T12:00:00` : null),
        weekly: daily?.weekly ?? Array<number>(TREND_WEEKS).fill(0),
      });
    }
    return skills.sort((a, b) => a.name.localeCompare(b.name));
  }

  /** One skill's SKILL.md and file list, or null for an unknown or invalid name. */
  read(name: string): SkillDetail | null {
    if (!/^[a-z0-9][a-z0-9_-]{0,80}$/i.test(name)) return null;
    const dir = join(this.dir, name);
    try {
      const text = readFileSync(join(dir, "SKILL.md"), "utf8").slice(0, 200_000);
      const files: string[] = [];
      const collect = (sub: string, depth: number) => {
        for (const e of readdirSync(join(dir, sub), { withFileTypes: true })) {
          if (SKIP(e.name)) continue;
          const rel = sub ? `${sub}/${e.name}` : e.name;
          if (e.isDirectory() && depth < 3) collect(rel, depth + 1);
          else if (e.isFile()) files.push(rel);
        }
      };
      collect("", 0);
      return { name, path: dir, text, files: files.sort().slice(0, 200) };
    } catch {
      return null;
    }
  }

  /** Minimal YAML front matter reader: `key: value`, quoted values, and `|`/`>` block values. */
  private static frontMatter(text: string) {
    const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
    const out: Record<string, string> = {};
    if (!m) return out;
    const lines = m[1].split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const kv = /^([A-Za-z_-]+):\s*(.*)$/.exec(lines[i]);
      if (!kv) continue;
      let value = kv[2].trim();
      if (/^[|>][-+]?$/.test(value) || value === "") {
        const block: string[] = [];
        while (i + 1 < lines.length && /^\s+\S/.test(lines[i + 1])) block.push(lines[++i].trim());
        value = block.join(" ");
      } else if (value.startsWith("'") && value.endsWith("'")) value = value.slice(1, -1).replace(/''/g, "'");
      else if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1).replace(/\\"/g, '"');
      out[kv[1]] = value;
    }
    return out;
  }

  /** skill-router's numbered sections ("## 2. Reviews") list skills as `name`; the first section naming a skill wins. */
  private routerCategories() {
    const map = new Map<string, string>();
    try {
      let section = "";
      for (const line of readFileSync(join(this.dir, "skill-router", "SKILL.md"), "utf8").split("\n")) {
        const head = /^##\s+\d+\.\s+(.+)$/.exec(line);
        if (head) {
          section = head[1]
            .replace(/\s*\(.*\)\s*$/, "")
            .replace(/`/g, "")
            .trim();
          continue;
        }
        if (/^##\s/.test(line)) {
          section = "";
          continue;
        }
        if (section)
          for (const m of line.matchAll(/`([a-z0-9][a-z0-9:_-]*)`/g)) if (!map.has(m[1])) map.set(m[1], section);
      }
    } catch {
      /* no skill-router: every skill is Uncategorized */
    }
    return map;
  }

  /** File and script counts and newest mtime in a skill folder (4 levels deep at most). */
  private static walk(dir: string, depth = 0): { files: number; scripts: number; newest: number } {
    let files = 0,
      scripts = 0,
      newest = 0;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (SKIP(entry.name)) continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory() && depth < 4) {
        const sub = SkillCatalog.walk(full, depth + 1);
        files += sub.files;
        scripts += sub.scripts;
        newest = Math.max(newest, sub.newest);
      } else if (entry.isFile()) {
        files++;
        if (/\.(py|sh|js|ts|mjs)$/.test(entry.name)) scripts++;
        newest = Math.max(newest, statSync(full).mtimeMs);
      }
    }
    return { files, scripts, newest };
  }

  private logFiles(dir = this.logs, depth = 0): string[] {
    const out: string[] = [];
    for (const entry of orIfMissing(() => readdirSync(dir, { withFileTypes: true }), [])) {
      const full = join(dir, entry.name);
      if (entry.isDirectory() && depth < 3) out.push(...this.logFiles(full, depth + 1));
      else if (entry.isFile() && entry.name.endsWith(".jsonl")) out.push(full);
    }
    return out;
  }

  private static async scan(file: string): Promise<Hit[]> {
    const hits: Hit[] = [];
    const lines = createInterface({ input: createReadStream(file, "utf8"), crlfDelay: Infinity });
    for await (const line of lines) {
      if (!line.includes('"skill":"') && !line.includes("<command-name>/")) continue;
      const at = /"timestamp":"([^"]+)"/.exec(line)?.[1] ?? "";
      for (const re of [SkillCatalog.SKILL_CALL, SkillCatalog.SLASH])
        for (const m of line.matchAll(re)) hits.push({ name: m[1].split(":").pop()!, at });
    }
    return hits;
  }

  /** Use count and last use per skill name. */
  private async usage() {
    const files = this.logFiles();
    for (const file of files)
      await this.usageCache.getOrBuild(file, statSync(file).mtimeMs, () => SkillCatalog.scan(file));
    this.usageCache.retain(files);
    try {
      skillUsageLog.record([...this.usageCache.values()].flatMap(({ value }) => value));
    } catch {
      /* Saving the daily counts is a bonus; the live counts below still work without it. */
    }
    const totals = new Map<string, { uses: number; last: string }>();
    for (const { value } of this.usageCache.values())
      for (const { name, at } of value) {
        const t = totals.get(name) ?? { uses: 0, last: "" };
        t.uses++;
        if (at > t.last) t.last = at;
        totals.set(name, t);
      }
    return totals;
  }
}

export const skillCatalog = new SkillCatalog();
