import { isoDay, parseDay } from "./format";

/* Skill runs started from Workbench (Updates page). Shared by the API and the UI. */

/** sync: Google Doc + calendar → journal. daily: draft today's entry. weekly: this week's report. */
export type RunKind = "sync" | "daily" | "weekly";
export const RUN_KINDS: readonly RunKind[] = ["sync", "daily", "weekly"];

export type RunStatus = "running" | "done" | "failed" | "busy";

export type Run = {
  id: number;
  kind: RunKind;
  /** The day (daily, sync) or week ("2026-12-06..2026-12-12") the run covers. */
  period: string;
  status: RunStatus;
  startedAt: string;
  finishedAt: string | null;
  /** Last lines the skill printed: what it did or why it stopped. */
  summary: string;
};

export type Week = { start: string; end: string };

export type WeeklyReport = Week & { file: string; text: string; updatedAt: string };

/** First weekday of a report week: 0 = Sunday, so a week runs Sunday to Saturday (Dec 6 – Dec 12, 2026). */
export const WEEK_STARTS_ON = 0;

/** The 7-day report week that contains `iso`. */
export function weekOf(iso: string = isoDay()): Week {
  const day = parseDay(iso);
  const start = new Date(day);
  start.setDate(day.getDate() - ((day.getDay() - WEEK_STARTS_ON + 7) % 7));
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  return { start: isoDay(start), end: isoDay(end) };
}

export const weekKey = (week: Week) => `${week.start}..${week.end}`;
