import { parseDay } from "@/lib/shared/format";
import type { JournalEntry } from "@/lib/shared/types";

/** Which text of an entry to show: the refined copy (when there is one) or the original. */
export type Mode = "refined" | "original";

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** An entry in the Google Doc's own layout, for pasting back into the doc. */
export function docBlock(entry: JournalEntry) {
  const d = parseDay(entry.date);
  const labels = entry.labels.length ? " | " + entry.labels.join(" | ") : "";
  return `## ${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}${labels}\n\nNotes:\n\n${entry.body}`;
}
