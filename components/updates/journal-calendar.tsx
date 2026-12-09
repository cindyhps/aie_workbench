"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { config } from "@/lib/config";
import { isoDay, parseDay } from "@/lib/shared/format";
import type { JournalEntry as Entry } from "@/lib/shared/types";
import EntryCard from "./entry-card";
import { MONTHS, type Mode } from "./journal-format";

/* ---------- Calendar strip: one compact month grid per month, swipe or use the arrows ----------
 * The months shown come from journal.calendarFrom / calendarTo in config/workbench.json. */
const CAL_START = parseDay(config.calendarRange.from);
const CAL_END = (() => {
  const d = parseDay(config.calendarRange.to);
  return new Date(d.getFullYear(), d.getMonth() + 1, 0);
})();

export default function JournalCalendar({
  entries,
  todayIso,
  mode,
  onCopy,
}: {
  entries: Entry[];
  todayIso: string;
  mode: Mode;
  onCopy: (entry: Entry) => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const strip = useRef<HTMLDivElement>(null);
  const byDate = useMemo(() => new Map(entries.map((e) => [e.date, e])), [entries]);
  const months = useMemo(() => {
    const out: Date[] = [];
    for (let d = new Date(CAL_START); d <= CAL_END; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) out.push(d);
    return out;
  }, []);

  /* Open with the current month at the right edge, so recent history is in view. */
  useEffect(() => {
    const el = strip.current;
    const key = todayIso.slice(0, 7);
    const target =
      el?.querySelector<HTMLElement>(`[data-month="${key}"]`) ??
      (todayIso > isoDay(CAL_END) ? (el?.lastElementChild as HTMLElement) : null);
    if (el && target) el.scrollLeft = target.offsetLeft - el.offsetLeft + target.offsetWidth + 8 - el.clientWidth;
  }, [todayIso]);

  const scroll = (dir: number) =>
    strip.current?.scrollBy({ left: dir * strip.current.clientWidth * 0.8, behavior: "smooth" });
  /* Day counts up to yesterday (today is still being written). Each day counts once, by the colour it has
   * in the grid: a day off (holiday or leave) wins over draft, and any other final day is an entry. */
  const tally = useMemo(() => {
    const t = { entry: 0, draft: 0, leave: 0, holiday: 0 };
    for (const e of entries) {
      if (e.date >= todayIso) continue;
      const off = config.dayOff(e.labels);
      if (off) t[off]++;
      else if (e.status === "draft") t.draft++;
      else t.entry++;
    }
    return t;
  }, [entries, todayIso]);
  const picked = selected ? byDate.get(selected) : undefined;
  const pickedDate = selected ? parseDay(selected) : null;

  return (
    <section className="journalCal" aria-label="Journal calendar">
      <header className="journalCalHead">
        <div
          className="journalCalLegend"
          aria-label={`Up to yesterday: ${tally.entry} entry days, ${tally.draft} drafts, ${tally.leave} leave days, ${tally.holiday} holidays`}
        >
          <span>
            <i className="calDay has" />
            Entry<b>{tally.entry}</b>
          </span>
          <span>
            <i className="calDay has draft" />
            Draft<b>{tally.draft}</b>
          </span>
          <span>
            <i className="calDay has leave" />
            Leave<b>{tally.leave}</b>
          </span>
          <span>
            <i className="calDay has holiday" />
            Holiday<b>{tally.holiday}</b>
          </span>
          <span>
            <i className="calDay" />
            No entry
          </span>
          <small className="journalCalAsOf">up to yesterday</small>
        </div>
        <div className="journalCalNav">
          <button className="iconButton" onClick={() => scroll(-1)} aria-label="Earlier months">
            <ChevronLeft size={18} />
          </button>
          <button className="iconButton" onClick={() => scroll(1)} aria-label="Later months">
            <ChevronRight size={18} />
          </button>
        </div>
      </header>
      <div className="journalCalStrip" ref={strip}>
        {months.map((m) => {
          const key = isoDay(m).slice(0, 7);
          const days = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
          const lead = (m.getDay() + 6) % 7; /* Monday first */
          const count = [...byDate.keys()].filter((d) => d.startsWith(key)).length;
          return (
            <div className="calMonth" key={key} data-month={key}>
              <div className="calMonthHead">
                <strong>{MONTHS[m.getMonth()]}</strong> <span>{m.getFullYear()}</span>
                {count > 0 && <small>{count}</small>}
              </div>
              <div className="calGrid">
                {["M", "T", "W", "T", "F", "S", "S"].map((w, i) => (
                  <span key={i} className="calWeekday" aria-hidden="true">
                    {w}
                  </span>
                ))}
                {Array.from({ length: lead }, (_, i) => (
                  <span key={`l${i}`} />
                ))}
                {Array.from({ length: days }, (_, i) => {
                  const iso = `${key}-${String(i + 1).padStart(2, "0")}`;
                  const e = byDate.get(iso);
                  const weekend = (lead + i) % 7 >= 5;
                  const off = e ? config.dayOff(e.labels) : null;
                  const cls = [
                    "calDay",
                    e && "has",
                    e?.status === "draft" && "draft",
                    off,
                    weekend && "weekend",
                    iso > todayIso && "future",
                    iso === todayIso && "today",
                    iso === selected && "selected",
                  ]
                    .filter(Boolean)
                    .join(" ");
                  return (
                    <button
                      key={iso}
                      className={cls}
                      aria-pressed={iso === selected}
                      onClick={() => setSelected(iso === selected ? null : iso)}
                      aria-label={`${parseDay(iso).toDateString()}${off ? `, ${off}` : e ? (e.status === "draft" ? ", draft entry" : ", has entry") : ", no entry"}`}
                      title={`${parseDay(iso).toDateString()}${off ? ` · ${off}` : e ? "" : " · no entry"}`}
                    />
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      {pickedDate && (
        <div className="journalCalDetail">
          <div className="journalCalDetailHead">
            <h3>
              {pickedDate.toLocaleDateString("en-US", {
                weekday: "long",
                month: "long",
                day: "numeric",
                year: "numeric",
              })}
            </h3>
            <button className="iconButton" onClick={() => setSelected(null)} aria-label="Close day notes">
              <X size={18} />
            </button>
          </div>
          {picked ? (
            <EntryCard entry={picked} mode={mode} onCopy={onCopy} />
          ) : (
            <p className="journalEmpty">No notes for this day.</p>
          )}
        </div>
      )}
    </section>
  );
}
