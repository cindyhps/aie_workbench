import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Week, WeeklyReport } from "../shared/runs";
import { orIfMissing, readTextOr } from "./core/files";
import { env } from "./env";

const FILE = /^weekly_report_(\d{4}-\d{2}-\d{2})_to_(\d{4}-\d{2}-\d{2})\.md$/;

/**
 * Weekly reports written by the weekly-report skill when it runs from Workbench:
 * <dataDir>/weekly/weekly_report_<start>_to_<end>.md. Read-only here.
 */
export class WeeklyReports {
  private static readonly MAX_BYTES = 512 * 1024;

  constructor(readonly dir = join(env.dataDir, "weekly")) {}

  fileFor(week: Week) {
    return join(this.dir, `weekly_report_${week.start}_to_${week.end}.md`);
  }

  /** The report for `week`, or null when it was not generated yet. */
  get(week: Week): WeeklyReport | null {
    const file = this.fileFor(week);
    const text = readTextOr(file, null, WeeklyReports.MAX_BYTES);
    if (text === null) return null;
    return { ...week, file, text, updatedAt: statSync(file).mtime.toISOString() };
  }

  /** Every saved week, newest first. */
  weeks(): Week[] {
    return orIfMissing(() => readdirSync(this.dir), [] as string[])
      .map((name) => FILE.exec(name))
      .filter((m): m is RegExpExecArray => m !== null)
      .map((m) => ({ start: m[1], end: m[2] }))
      .sort((a, b) => b.start.localeCompare(a.start));
  }
}

export const weeklyReports = new WeeklyReports();
