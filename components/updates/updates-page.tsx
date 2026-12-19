"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, RefreshCw, Search, Sparkles } from "lucide-react";
import { isoDay, parseDay } from "@/lib/shared/format";
import type { JournalEntry as Entry } from "@/lib/shared/types";
import type { Run, Week, WeeklyReport } from "@/lib/shared/runs";
import { api, messageOf } from "@/lib/client/api";
import { STORAGE_KEYS, copyRich, copyText, store } from "@/lib/client/browser";
import { Segmented } from "../ui/segmented";
import EntryCard from "./entry-card";
import { config } from "@/lib/config";
import JournalCalendar from "./journal-calendar";
import { docBlock, docHtml, type Mode } from "./journal-format";
import { outline } from "./journal-outline";
import SkillControls, { WeeklyReportCard } from "./skill-controls";
import { useSkillRuns } from "./use-skill-runs";

/* Updates page: the Daily Update journal as a calendar strip and a month-by-month timeline. Entries are
 * markdown copied from a Google Doc, rendered by journal-outline.tsx. The page never edits entries: Sync
 * imports the Google Doc, and the skill buttons run /daily-update (today's draft) and /weekly-report
 * (this week's report) in the background. */

export default function UpdatesPage({ onToast }: { onToast: (message: string) => void }) {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<Mode>("refined");
  /* Months fold to their heading; clicking the month name shows or hides all its days. The newest month starts open. */
  const [openMonths, setOpenMonths] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (store.text(STORAGE_KEYS.journalMode) === "original") setMode("original");
  }, []);
  function pickMode(next: Mode) {
    setMode(next);
    store.setText(STORAGE_KEYS.journalMode, next);
  }

  const [week, setWeek] = useState<Week | null>(null);
  const [report, setReport] = useState<WeeklyReport | null>(null);
  async function loadWeekly() {
    try {
      const body = await api.get<{ week: Week; report: WeeklyReport | null }>("/api/weekly");
      setWeek(body.week);
      setReport(body.report);
    } catch {
      /* The weekly card just stays hidden. */
    }
  }

  /* When a run finishes, re-read what it wrote and say how it went. */
  function finished(run: Run) {
    if (run.kind === "weekly") loadWeekly();
    else load();
    const first = run.summary.split("\n")[0] ?? "";
    const label = { sync: "Sync", daily: "Today's draft", weekly: "Weekly report" }[run.kind];
    onToast(run.status === "done" ? `${label} finished` : `${label}: ${first || "did not finish"}`);
  }
  const { runs, start, isRunning } = useSkillRuns(finished, onToast);
  const syncing = isRunning("sync");

  /* Sync: show the local files right away, then import the Google Doc and calendar in the background. */
  function sync() {
    load();
    loadWeekly();
    start("sync");
  }

  async function load() {
    setLoading(true);
    try {
      setEntries(
        (await api.get<{ entries: Entry[] }>("/api/journal", undefined, "Could not load the journal.")).entries,
      );
      setError("");
    } catch (err) {
      setError(messageOf(err, "Could not load the journal."));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    load();
    loadWeekly();
  }, []);

  /* Only days whose notes are written count: a header the doc already has for a coming day stays out. */
  const filled = useMemo(() => entries?.filter((e) => outline(e.body).length > 0) ?? null, [entries]);
  /* The calendar also marks leave and holiday days, which often have no notes at all. */
  const calendarDays = useMemo(
    () => entries?.filter((e) => outline(e.body).length > 0 || config.dayOff(e.labels)) ?? null,
    [entries],
  );

  const months = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (filled ?? []).filter(
      (e) => !q || [e.body, e.refined ?? "", e.labels.join(" ")].some((t) => t.toLowerCase().includes(q)),
    );
    const groups = new Map<string, Entry[]>();
    for (const e of list) groups.set(e.date.slice(0, 7), [...(groups.get(e.date.slice(0, 7)) ?? []), e]);
    return [...groups.entries()];
  }, [filled, query]);

  /* Opens the file manager on the server machine (which is this machine: Workbench runs on localhost). */
  async function showReportFile() {
    if (!report) return;
    try {
      await api.post("/api/weekly/reveal", "Could not open the file manager.", { date: report.start });
      onToast("Opened in the file manager");
    } catch (error) {
      onToast(messageOf(error, "Could not open the file manager."));
    }
  }

  /* Entries written here (the daily-update skill) that the Google Doc does not have yet. */
  const localOnly = useMemo(() => filled?.filter((e) => e.source !== "google-doc") ?? [], [filled]);

  /* Copies as rich text, so pasting into the Google Doc keeps the heading, bullets and links. */
  const copy = (entry: Entry) =>
    copyRich(docHtml(entry), docBlock(entry), onToast, "Copied, ready to paste in Google Docs");
  const copyLocal = () =>
    copyRich(
      localOnly.map(docHtml).join(""),
      localOnly.map(docBlock).join("\n\n"),
      onToast,
      "Copied, ready to paste in Google Docs (newest first)",
    );
  const todayIso = isoDay();

  return (
    <div className="journal">
      <section className="journalBar">
        <label className="journalSearch">
          <Search size={17} />
          <span className="srOnly">Search entries</span>
          <input
            type="search"
            placeholder="Search notes, PRs, labels…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <Segmented
          label="Text version"
          compact
          className="journalMode"
          options={["refined", "original"] as const}
          value={mode}
          onChange={pickMode}
          render={(m) => (m === "refined" ? "Refined" : "Original")}
        />
        <button
          className="secondary"
          onClick={sync}
          disabled={syncing}
          title="Import the Google Doc and calendar, then reload the journal"
        >
          <RefreshCw size={16} className={loading || syncing ? "spin" : undefined} /> {syncing ? "Syncing…" : "Sync"}
        </button>
      </section>

      <SkillControls
        todayIso={todayIso}
        week={week}
        runs={runs}
        onStart={start}
        localOnly={localOnly}
        onCopyLocal={copyLocal}
      />
      {report && (
        <WeeklyReportCard
          report={report}
          onCopy={() => copyText(report.text, onToast, "Weekly report copied")}
          onShowFile={showReportFile}
        />
      )}

      {filled && !filled.some((e) => e.date === todayIso) && (
        <section className="journalPrompt">
          <span className="contextIcon">
            <Sparkles size={18} />
          </span>
          <div>
            <strong>No entry for today yet</strong>
            <p>
              The scheduled sync drafts one for you a few times a day. To draft it now, click <b>Draft today</b>, or run{" "}
              <code>/daily-update</code> in Claude Code.
            </p>
          </div>
        </section>
      )}

      {calendarDays && <JournalCalendar entries={calendarDays} todayIso={todayIso} mode={mode} onCopy={copy} />}

      {error && <p className="journalEmpty">{error}</p>}
      {filled && filled.length === 0 && (
        <p className="journalEmpty">
          The journal is empty. Run <code>/daily-update</code> in Claude Code, or ask it to import your Google Doc.
        </p>
      )}
      {filled && filled.length > 0 && months.length === 0 && (
        <p className="journalEmpty">No entries match “{query}”.</p>
      )}

      {months.map(([month, list]) => {
        const d = parseDay(month + "-01");
        const wfh = list.filter((e) => e.labels.some((l) => /^home$/i.test(l))).length;
        /* The newest month is open unless closed; while searching, every month with a match is open. */
        const open = query.trim() ? true : (openMonths[month] ?? month === months[0][0]);
        return (
          <section className={`journalMonth${open ? " open" : ""}`} key={month} aria-labelledby={`m-${month}`}>
            <header className="journalMonthHead">
              <h2 id={`m-${month}`}>
                <button
                  className="journalMonthToggle"
                  aria-expanded={open}
                  aria-controls={`days-${month}`}
                  onClick={() => setOpenMonths((o) => ({ ...o, [month]: !open }))}
                >
                  {d.toLocaleString("en-US", { month: "long" })} <span>{d.getFullYear()}</span>
                  <ChevronDown className="journalMonthChevron" aria-hidden="true" />
                </button>
              </h2>
              <p>
                {list.length} {list.length === 1 ? "entry" : "entries"} · {wfh} from home
              </p>
            </header>
            {!open && (
              <button className="journalMonthPeek" onClick={() => setOpenMonths((o) => ({ ...o, [month]: true }))}>
                {list.slice(0, 12).map((e) => (
                  <span key={e.date} className={e.status === "draft" ? "draft" : ""}>
                    {parseDay(e.date).getDate()}
                  </span>
                ))}
                {list.length > 12 && <span className="more">+{list.length - 12}</span>}
                <em>Show all {list.length} days</em>
              </button>
            )}
            {open && (
              <ol className="journalTimeline" id={`days-${month}`}>
                {list.map((entry) => {
                  const day = parseDay(entry.date);
                  return (
                    <li key={entry.date} className={`journalEntry ${entry.status}`}>
                      <div className="journalDate" aria-hidden="true">
                        <strong>{day.getDate()}</strong>
                        <span>{day.toLocaleString("en-US", { weekday: "short" })}</span>
                      </div>
                      <EntryCard entry={entry} mode={mode} onCopy={copy} />
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        );
      })}
    </div>
  );
}
