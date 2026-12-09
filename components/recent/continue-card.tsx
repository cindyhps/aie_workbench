"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, BookOpen, Check, ChevronDown, History, Terminal } from "lucide-react";
import { ago, parseDay } from "@/lib/shared/format";
import type { TodayJournal, TodaySession } from "@/lib/shared/types";
import { STORAGE_KEYS, store } from "@/lib/client/browser";
import { shortDay } from "./focus-plan";

type Props = {
  /** null while loading. */
  data: { journal: TodayJournal | null; sessions: TodaySession[] } | null;
  checkpoint: { pr: number; note: string } | null;
  nowMs: number;
  onOpenPr: (n: number) => void;
  onOpenUpdates: () => void;
};

/** "Continue from last time": the last journal day, the latest checkpoint, and the last Claude Code session.
 *  It folds away, and remembers whether it was open. */
export default function ContinueCard({ data, checkpoint, nowMs, onOpenPr, onOpenUpdates }: Props) {
  const [open, setOpen] = useState(true);
  useEffect(() => {
    if (store.text(STORAGE_KEYS.continueOpen) === "0") setOpen(false);
  }, []);

  const journal = data?.journal;
  const session = data?.sessions[0];

  return (
    <details
      className="surface todayCard todayCollapse"
      open={open}
      onToggle={(event) => {
        const isOpen = (event.currentTarget as HTMLDetailsElement).open;
        setOpen(isOpen);
        store.setText(STORAGE_KEYS.continueOpen, isOpen ? "1" : "0");
      }}
    >
      <summary className="todayCardHead">
        <span className="contextIcon">
          <History size={18} />
        </span>
        <h2 id="today-continue">Continue from last time</h2>
        {!open && journal && (
          <span className="quiet todayPeek">
            {shortDay(journal.date)} · {journal.highlights.length} highlights{session ? " · last session" : ""}
          </span>
        )}
        <ChevronDown size={18} className="todayChevron" aria-hidden="true" />
      </summary>

      {!data ? (
        <p className="quiet todayPad">Loading…</p>
      ) : !journal && !checkpoint && !session ? (
        <p className="quiet todayPad">
          Nothing to pick up yet. Run <code>/daily-update</code> in Claude Code to write your first journal entry.
        </p>
      ) : (
        <div className="todayContinue">
          {journal && (
            <div className="todayBlock">
              <div className="todayBlockHead">
                <BookOpen size={15} />
                <strong>
                  {parseDay(journal.date).toLocaleDateString("en-US", {
                    weekday: "long",
                    month: "short",
                    day: "numeric",
                  })}
                </strong>
                {journal.labels.map((label) => (
                  <span key={label} className="tag soft">
                    {label}
                  </span>
                ))}
                <button className="textButton" onClick={onOpenUpdates}>
                  Open in Updates <ArrowUpRight size={14} />
                </button>
              </div>
              <ul className="todayHighlights">
                {journal.highlights.map((h) => (
                  <li key={h.text}>
                    <strong>{h.text}</strong>
                    {h.children.length > 0 && <span>{h.children.join(" · ")}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {checkpoint && (
            <div className="todayBlock">
              <div className="todayBlockHead">
                <Check size={15} />
                <strong>Checkpoint · PR #{checkpoint.pr}</strong>
                <button className="textButton" onClick={() => onOpenPr(checkpoint.pr)}>
                  Open PR <ArrowUpRight size={14} />
                </button>
              </div>
              <p className="todayNote">{checkpoint.note}</p>
            </div>
          )}
          {session && (
            <div className="todayBlock">
              <div className="todayBlockHead">
                <Terminal size={15} />
                <strong>Last Claude Code session</strong>
                <span className="quiet">
                  {session.folder} · {ago(session.at, nowMs)}
                </span>
              </div>
              <p className="todayNote">“{session.prompt}”</p>
            </div>
          )}
        </div>
      )}
    </details>
  );
}
