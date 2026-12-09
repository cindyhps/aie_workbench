import type { Day } from "../shared/focus";
import { WorkbenchDatabase } from "./core/database";
import { HttpError } from "./core/http";

/* Daily focus lists from the Recent page, one row per day in Workbench's SQLite file. Days are kept for
 * good (a day is a few hundred bytes), so they double as a record of what each day was about. */

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS focus_days (
    date TEXT PRIMARY KEY,
    data TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export class FocusStore {
  private get db() {
    return WorkbenchDatabase.schema(SCHEMA);
  }

  /** Saved days from `from` (YYYY-MM-DD) on, keyed by date. */
  days(from: string): Record<string, Day> {
    if (!ISO_DAY.test(from)) throw new HttpError(400, "from must be YYYY-MM-DD.");
    const rows = this.db.prepare("SELECT date, data FROM focus_days WHERE date >= ? ORDER BY date").all(from) as {
      date: string;
      data: string;
    }[];
    return Object.fromEntries(rows.map((r) => [r.date, JSON.parse(r.data) as Day]));
  }

  /** Whether any day was ever saved (false until the first save or import). */
  get empty() {
    return !this.db.prepare("SELECT 1 FROM focus_days LIMIT 1").get();
  }

  /** Saves one day, replacing what was saved for it. */
  saveDay(date: unknown, day: unknown) {
    const [d, value] = FocusStore.validate(date, day);
    this.db
      .prepare(
        "INSERT INTO focus_days (date, data, updated_at) VALUES (?, ?, ?) " +
          "ON CONFLICT (date) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at",
      )
      .run(d, JSON.stringify(value), new Date().toISOString());
  }

  /** One-time move from the browser's localStorage: adds days the database does not have yet. */
  importDays(days: unknown): number {
    if (!days || typeof days !== "object") throw new HttpError(400, "days must be an object.");
    const insert = this.db.prepare("INSERT OR IGNORE INTO focus_days (date, data, updated_at) VALUES (?, ?, ?)");
    const now = new Date().toISOString();
    let added = 0;
    for (const [date, day] of Object.entries(days)) {
      const [d, value] = FocusStore.validate(date, day);
      added += Number(insert.run(d, JSON.stringify(value), now).changes);
    }
    return added;
  }

  private static validate(date: unknown, day: unknown): [string, Day] {
    const d = day as Day | null;
    if (typeof date !== "string" || !ISO_DAY.test(date)) throw new HttpError(400, "date must be YYYY-MM-DD.");
    if (!d || !Array.isArray(d.focus) || !Array.isArray(d.dismissed)) throw new HttpError(400, "Not a focus day.");
    return [date, { focus: d.focus, dismissed: d.dismissed }];
  }
}

export const focusStore = new FocusStore();
