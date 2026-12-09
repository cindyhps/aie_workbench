import type { DatabaseSync } from "node:sqlite";
import { WorkbenchDatabase } from "./database";

/**
 * An append-only log of short text lines in one SQLite table: `(id, at, <subject>, line)`. Used for change
 * histories (Kanban cards, PR statuses) where a readable sentence is all that is needed, which keeps the
 * table small. Lines older than `keepDays` are pruned whenever new lines are added.
 */
export class TextHistory {
  private readonly ddl: string;

  constructor(
    private readonly table: string,
    /** Column that says what a line is about, e.g. "project" or "pr" ("owner/repo#12"). */
    private readonly subject: string,
    private readonly keepDays = 365,
  ) {
    if (!/^\w+$/.test(table) || !/^\w+$/.test(subject)) throw new Error("Invalid history table.");
    this.ddl = `
      CREATE TABLE IF NOT EXISTS ${table} (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        at TEXT NOT NULL,
        ${subject} TEXT NOT NULL,
        line TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS ${table}_at ON ${table} (at);
      CREATE INDEX IF NOT EXISTS ${table}_${subject} ON ${table} (${subject});
    `;
  }

  private get db(): DatabaseSync {
    return WorkbenchDatabase.schema(this.ddl);
  }

  /** Adds lines stamped `at`. Run inside the caller's transaction when it has one. */
  add(lines: { subject: string; line: string }[], at = new Date().toISOString()) {
    const db = this.db;
    const insert = db.prepare(`INSERT INTO ${this.table} (at, ${this.subject}, line) VALUES (?, ?, ?)`);
    for (const l of lines) insert.run(at, l.subject, l.line);
    if (lines.length) {
      const cutoff = new Date(Date.now() - this.keepDays * 86_400_000).toISOString();
      db.prepare(`DELETE FROM ${this.table} WHERE at < ?`).run(cutoff);
    }
  }

  /** Newest lines first; `subject` limits them to one subject, or to subjects starting with it (`prefix`). */
  list({ subject, prefix = false, limit = 200 }: { subject?: string | null; prefix?: boolean; limit?: number } = {}) {
    const n = Math.min(Math.max(1, limit), 2000);
    const cols = `at, ${this.subject} AS subject, line`;
    const rows = subject
      ? this.db
          .prepare(
            `SELECT ${cols} FROM ${this.table} WHERE ${this.subject} ${prefix ? "LIKE ? ESCAPE '\\'" : "= ?"} ORDER BY id DESC LIMIT ?`,
          )
          .all(prefix ? `${subject.replace(/[\\%_]/g, "\\$&")}%` : subject, n)
      : this.db.prepare(`SELECT ${cols} FROM ${this.table} ORDER BY id DESC LIMIT ?`).all(n);
    return rows as { at: string; subject: string; line: string }[];
  }
}
