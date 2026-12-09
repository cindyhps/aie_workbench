import { WorkbenchDatabase } from "./core/database";
import { HttpError } from "./core/http";

/* Checkpoints: a short note per PR number ("what should my next session know?"), written in the Develop
 * page's task context. Saved in Workbench's SQLite file so they are not lost with the browser's data. */

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS pr_checkpoints (
    pr INTEGER PRIMARY KEY,
    note TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`;
const MAX_NOTE = 20_000;

export type CheckpointMap = { notes: Record<number, string>; noteAt: Record<number, string> };

export class CheckpointStore {
  private get db() {
    return WorkbenchDatabase.schema(SCHEMA);
  }

  all(): CheckpointMap {
    const rows = this.db.prepare("SELECT pr, note, updated_at FROM pr_checkpoints").all() as {
      pr: number;
      note: string;
      updated_at: string;
    }[];
    return {
      notes: Object.fromEntries(rows.map((r) => [r.pr, r.note])),
      noteAt: Object.fromEntries(rows.map((r) => [r.pr, r.updated_at])),
    };
  }

  /** Saves the note for a PR (an empty note is kept, so clearing a note is saved too). */
  save(pr: unknown, note: unknown, at = new Date().toISOString()) {
    if (!Number.isInteger(pr) || (pr as number) <= 0) throw new HttpError(400, "pr must be a PR number.");
    if (typeof note !== "string" || note.length > MAX_NOTE) throw new HttpError(400, "note must be text.");
    this.db
      .prepare(
        "INSERT INTO pr_checkpoints (pr, note, updated_at) VALUES (?, ?, ?) " +
          "ON CONFLICT (pr) DO UPDATE SET note = excluded.note, updated_at = excluded.updated_at " +
          "WHERE excluded.updated_at >= pr_checkpoints.updated_at",
      )
      .run(pr as number, note, at);
  }

  /** One-time move from the browser's localStorage. A note already saved here wins when it is newer. */
  importAll(input: Partial<CheckpointMap>): number {
    let n = 0;
    for (const [key, note] of Object.entries(input.notes ?? {})) {
      if (!note) continue;
      this.save(Number(key), note, input.noteAt?.[Number(key)] || new Date(0).toISOString());
      n++;
    }
    return n;
  }
}

export const checkpointStore = new CheckpointStore();
