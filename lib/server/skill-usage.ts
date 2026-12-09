import { isoDay, parseDay } from "../shared/format";
import { WorkbenchDatabase } from "./core/database";

/* Skill use per day, saved so the counts outlive Claude Code's session logs (which are cleaned up after a
 * while). Each scan of the logs counts uses per (day, skill); a saved day only ever goes up, so days whose
 * logs were deleted keep their count. One small row per skill per day it was used. */

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS skill_usage_daily (
    day TEXT NOT NULL,
    skill TEXT NOT NULL,
    uses INTEGER NOT NULL,
    PRIMARY KEY (day, skill)
  );
`;
/** Weeks of history in each skill's `weekly` counts. */
export const TREND_WEEKS = 8;

export type Usage = { uses: number; lastDay: string; weekly: number[] };

export class SkillUsageLog {
  private get db() {
    return WorkbenchDatabase.schema(SCHEMA);
  }

  /** Saves per-day counts from a scan of the session logs (`at` is each use's ISO timestamp). */
  record(hits: { name: string; at: string }[]) {
    const counts = new Map<string, number>();
    for (const { name, at } of hits) {
      if (!at) continue;
      const key = `${isoDay(new Date(at))}\u0000${name}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const db = this.db;
    const upsert = db.prepare(
      "INSERT INTO skill_usage_daily (day, skill, uses) VALUES (?, ?, ?) " +
        "ON CONFLICT (day, skill) DO UPDATE SET uses = MAX(uses, excluded.uses)",
    );
    db.exec("BEGIN");
    try {
      for (const [key, n] of counts) {
        const [day, skill] = key.split("\u0000");
        upsert.run(day, skill, n);
      }
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  /** Per skill: all-time uses, last day used, and uses per week for the last TREND_WEEKS weeks (oldest first). */
  usage(today = isoDay()): Map<string, Usage> {
    const rows = this.db.prepare("SELECT day, skill, uses FROM skill_usage_daily").all() as {
      day: string;
      skill: string;
      uses: number;
    }[];
    const end = parseDay(today).getTime();
    const out = new Map<string, Usage>();
    for (const r of rows) {
      const u = out.get(r.skill) ?? { uses: 0, lastDay: "", weekly: Array<number>(TREND_WEEKS).fill(0) };
      u.uses += r.uses;
      if (r.day > u.lastDay) u.lastDay = r.day;
      const weeksAgo = Math.floor((end - parseDay(r.day).getTime()) / (7 * 86_400_000));
      if (weeksAgo >= 0 && weeksAgo < TREND_WEEKS) u.weekly[TREND_WEEKS - 1 - weeksAgo] += r.uses;
      out.set(r.skill, u);
    }
    return out;
  }
}

export const skillUsageLog = new SkillUsageLog();
