"use client";

import type { ReactNode } from "react";
import { CalendarRange, Copy, FolderOpen, LoaderCircle, PenLine } from "lucide-react";
import { ago, dayLabel, shortDate } from "@/lib/shared/format";
import type { JournalEntry } from "@/lib/shared/types";
import type { Run, RunKind, Week, WeeklyReport } from "@/lib/shared/runs";

/** "Dec 6 – Dec 12, 2026". */
export const weekLabel = (week: Week) => `${shortDate(week.start)} – ${shortDate(week.end)}, ${week.end.slice(0, 4)}`;

/** One line about the last run: running, finished, or why it stopped. */
function RunLine({ run }: { run: Run | null | undefined }) {
  if (!run) return <p className="runLine">Not run yet</p>;
  if (run.status === "running")
    return (
      <p className="runLine running">
        <LoaderCircle size={14} className="spin" aria-hidden="true" /> Running…
      </p>
    );
  const when = ago(run.finishedAt ?? run.startedAt);
  const label =
    run.status === "done" ? `Last run ${when}` : run.status === "busy" ? "Skipped, sync was busy" : `Failed ${when}`;
  // The full output stays in the tooltip; the card only says when and how it ended.
  return (
    <p className={`runLine ${run.status}`} title={run.summary}>
      {label}
    </p>
  );
}

function Action(props: {
  icon: ReactNode;
  title: string;
  detail: string;
  run: Run | null | undefined;
  button: string;
  onStart: () => void;
  children?: ReactNode;
}) {
  const running = props.run?.status === "running";
  return (
    <article className="journalAction surface">
      <span className="contextIcon">{props.icon}</span>
      <div className="journalActionText">
        <strong>{props.title}</strong>
        <p>{props.detail}</p>
        <RunLine run={props.run} />
        {props.children}
      </div>
      <button className="secondary" onClick={props.onStart} disabled={running} aria-busy={running}>
        {running ? "Running…" : props.button}
      </button>
    </article>
  );
}

/**
 * The two skill buttons on the Updates page: draft today's daily update (daily-update skill) and summarize
 * the 7-day report week (weekly-report skill), with the latest run of each and the entries the Google Doc
 * does not have yet.
 */
export default function SkillControls(props: {
  todayIso: string;
  week: Week | null;
  runs: Record<RunKind, Run | null> | null;
  onStart: (kind: RunKind) => void;
  /** Entries written in Workbench that are not in the Google Doc yet, newest first. */
  localOnly: JournalEntry[];
  onCopyLocal: () => void;
}) {
  const { runs, localOnly } = props;
  return (
    <section className="journalActions" aria-label="Skills">
      <Action
        icon={<PenLine size={18} />}
        title="Daily update"
        detail={dayLabel(props.todayIso)}
        run={runs?.daily}
        button="Draft today"
        onStart={() => props.onStart("daily")}
      >
        {localOnly.length > 0 && (
          <p className="localOnly">
            Not in doc:{" "}
            {localOnly.map((e, i) => (
              <span key={e.date}>
                {i > 0 && ", "}
                {shortDate(e.date)}
                {e.status === "draft" && <em> (draft)</em>}
              </span>
            ))}
            <button className="linkButton" onClick={props.onCopyLocal}>
              <Copy size={13} aria-hidden="true" /> Copy
            </button>
          </p>
        )}
      </Action>
      <Action
        icon={<CalendarRange size={18} />}
        title="Weekly report"
        detail={props.week ? weekLabel(props.week) : "This week (Sun – Sat)"}
        run={runs?.weekly}
        button="Summarize"
        onStart={() => props.onStart("weekly")}
      />
    </section>
  );
}

/** The saved report of the current week, folded until opened. */
export function WeeklyReportCard({
  report,
  onCopy,
  onShowFile,
}: {
  report: WeeklyReport;
  onCopy: () => void;
  onShowFile: () => void;
}) {
  return (
    <details className="weeklyReport surface">
      <summary>
        <strong>Report · {weekLabel(report)}</strong>
        <span>Updated {ago(report.updatedAt)}</span>
      </summary>
      <div className="weeklyReportTools">
        <code title={report.file}>{report.file}</code>
        <button className="secondary" onClick={onShowFile} title="Open the folder with this file selected">
          <FolderOpen size={15} /> Show file
        </button>
        <button className="secondary" onClick={onCopy}>
          <Copy size={15} /> Copy
        </button>
      </div>
      <pre className="weeklyReportText">{report.text}</pre>
    </details>
  );
}
