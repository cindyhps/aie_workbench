import type { TodayJournal } from "../shared/types";
import { outlineRows } from "../shared/markdown";
import { journal, type JournalRepository } from "./journal";

/**
 * "Continue from last time" on the Recent page: the last journal day before today, reduced to its top
 * highlights, plus the follow-ups found in it. A line is a follow-up when it starts with one of FOLLOW_UP,
 * or sits under a short heading matching NEXT_HEADING. Both lists mix English and Indonesian; extend freely.
 */
export class LastJournalSummary {
  static readonly FOLLOW_UP =
    /^(wait(ing)? for|follow[- ]?up|request|lanjut|todo|to do|need to|perlu|plan to|next:|pending|blocked)/i;
  static readonly NEXT_HEADING = /\b(next( step| action)?s?|plan|rencana|besok|todo|to do)\b/i;

  constructor(private readonly entries: JournalRepository = journal) {}

  before(todayIso: string): TodayJournal | null {
    const entry = this.entries.list().find((e) => e.date < todayIso && outlineRows(e.body).length > 0);
    if (!entry) return null;
    const rows = outlineRows(entry.refined ?? entry.body);
    return {
      date: entry.date,
      labels: entry.labels,
      status: entry.status,
      highlights: LastJournalSummary.highlights(rows),
      followUps: LastJournalSummary.followUps(rows),
    };
  }

  /** Top-level lines (up to 5), each with up to 3 of its direct children. */
  private static highlights(rows: { indent: number; text: string }[]) {
    const top = Math.min(...rows.map((r) => r.indent));
    const out: TodayJournal["highlights"] = [];
    let child = Infinity;
    for (const r of rows) {
      if (r.indent === top) {
        out.push({ text: r.text, children: [] });
        child = Infinity;
        continue;
      }
      const head = out[out.length - 1];
      if (!head) continue;
      child = Math.min(child, r.indent);
      if (r.indent === child && head.children.length < 3) head.children.push(r.text);
    }
    return out.slice(0, 5);
  }

  private static followUps(rows: { indent: number; text: string }[]) {
    const out: string[] = [];
    let under = -1;
    for (const r of rows) {
      if (under >= 0 && r.indent <= under) under = -1;
      if (under >= 0 || this.FOLLOW_UP.test(r.text)) out.push(r.text);
      else if (this.NEXT_HEADING.test(r.text) && r.text.length < 40) under = r.indent;
    }
    return [...new Set(out)].slice(0, 12);
  }
}

export const lastJournal = new LastJournalSummary();
