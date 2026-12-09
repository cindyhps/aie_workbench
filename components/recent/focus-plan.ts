import { config } from "@/lib/config";
import { parseDay } from "@/lib/shared/format";
import type { RecentPr } from "@/lib/client/pr-workspace";
import type { TodayJournal } from "@/lib/shared/types";
import type { Day, Focus, Link, Source } from "@/lib/shared/focus";

/* Today's focus: up to MAX_FOCUS items per day, plus suggestions from yesterday's unfinished items, the
 * Kanban board, the journal's follow-ups, and my open PRs. Pure logic, no React. Days are saved on the server
 * (SQLite, see lib/server/focus.ts); the page loads the last KEEP_DAYS of them. */

export const MAX_FOCUS = 3;
/** Days loaded for "From yesterday" suggestions. Older days stay saved on the server. */
export const KEEP_DAYS = 21;

export type { Day, Focus, Link, Source } from "@/lib/shared/focus";
export type Suggestion = { key: string; text: string; source: Source; detail?: string; link?: Link };
export type SuggestionGroup = { id: Source; title: string; items: Suggestion[] };
/** A Kanban card in progress or in review, read from the board's saved state. */
export type ActiveTask = { id: string; title: string; project: string; column: "inProgress" | "inReview" };

export const SOURCE_LABELS: Record<Source, string> = {
  manual: "Manual",
  yesterday: "From yesterday",
  journal: "Journal",
  kanban: "Kanban",
  pr: "Pull request",
};
const COLUMN_LABELS = { inProgress: "In progress", inReview: "In review" };

export const emptyDay = (): Day => ({ focus: [], dismissed: [] });
const projectShort = (id: string) => config.projects.find((p) => p.id === id)?.short ?? id;
export const shortDay = (iso: string) =>
  parseDay(iso).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

/** Every saved day, keyed by ISO date. Immutable: each change returns a new plan. */
export class FocusPlan {
  constructor(readonly days: Readonly<Record<string, Day>> = {}) {}

  day(iso: string): Day {
    return this.days[iso] ?? emptyDay();
  }

  /** A plan with one day changed. */
  update(iso: string, change: (day: Day) => Day) {
    return new FocusPlan({ ...this.days, [iso]: change(this.day(iso)) });
  }

  add(iso: string, text: string, source: Source, link?: Link) {
    return this.update(iso, (d) => ({
      ...d,
      focus: [...d.focus, { id: crypto.randomUUID(), text, done: false, source, link }],
    }));
  }
  toggle(iso: string, id: string) {
    return this.update(iso, (d) => ({ ...d, focus: d.focus.map((f) => (f.id === id ? { ...f, done: !f.done } : f)) }));
  }
  remove(iso: string, id: string) {
    return this.update(iso, (d) => ({ ...d, focus: d.focus.filter((f) => f.id !== id) }));
  }
  /** Hide a suggestion for the rest of the day. */
  dismiss(iso: string, key: string) {
    return this.update(iso, (d) => ({ ...d, dismissed: [...d.dismissed, key] }));
  }

  /** Unfinished items of the most recent earlier day that has any. */
  carriedInto(iso: string): Focus[] {
    const previous = Object.keys(this.days)
      .filter((d) => d < iso)
      .sort()
      .reverse()
      .find((d) => this.days[d].focus.some((f) => !f.done));
    return previous ? this.days[previous].focus.filter((f) => !f.done) : [];
  }

  /** Suggestion groups for a day, without items already in focus or dismissed. Empty groups are left out. */
  suggestions(
    iso: string,
    sources: { tasks: ActiveTask[]; journal: TodayJournal | null; recentPrs: RecentPr[] },
  ): SuggestionGroup[] {
    const day = this.day(iso);
    const taken = new Set(day.focus.map((f) => f.text.toLowerCase()));
    const hidden = new Set(day.dismissed);
    const keep = (s: Suggestion) => !taken.has(s.text.toLowerCase()) && !hidden.has(s.key);
    const { tasks, journal, recentPrs } = sources;

    const groups: SuggestionGroup[] = [
      {
        id: "yesterday",
        title: "From yesterday",
        items: this.carriedInto(iso).map((f) => ({
          key: `y:${f.text}`,
          text: f.text,
          source: "yesterday",
          detail: SOURCE_LABELS[f.source],
          link: f.link,
        })),
      },
      {
        id: "kanban",
        title: "Kanban",
        items: tasks.map((task) => ({
          key: `k:${task.id}`,
          text: task.title,
          source: "kanban",
          detail: `${projectShort(task.project)} · ${COLUMN_LABELS[task.column]}`,
          link: { view: "Develop" },
        })),
      },
      {
        id: "journal",
        title: journal ? `Journal · ${shortDay(journal.date)}` : "Journal",
        items: (journal?.followUps ?? []).map((text) => ({
          key: `j:${text}`,
          text,
          source: "journal",
          link: { view: "Updates" },
        })),
      },
      {
        id: "pr",
        title: "Pull requests",
        items: recentPrs
          .filter((p) => p.author === "you")
          .map((p) => ({
            key: `p:${p.project}:${p.number}`,
            text: `#${p.number} ${p.title}`,
            source: "pr",
            detail: p.label,
            link: { pr: p.number, project: p.project },
          })),
      },
    ];
    return groups.map((g) => ({ ...g, items: g.items.filter(keep) })).filter((g) => g.items.length);
  }
}
