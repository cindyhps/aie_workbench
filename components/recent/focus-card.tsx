"use client";

import { useState } from "react";
import { ArrowUpRight, Check, Plus, Sparkles, X } from "lucide-react";
import { MAX_FOCUS, SOURCE_LABELS, type Day, type Link, type Source, type SuggestionGroup } from "./focus-plan";

/** Suggestions shown per group before "Show all". */
const PREVIEW = 3;

type Props = {
  day: Day;
  groups: SuggestionGroup[];
  onAdd: (text: string, source: Source, link?: Link) => void;
  onToggle: (id: string) => void;
  onRemove: (id: string) => void;
  onDismiss: (key: string) => void;
  onFollow: (link: Link) => void;
};

/** Today's focus list (up to MAX_FOCUS items) and the suggestions to fill it from. */
export default function FocusCard({ day, groups, onAdd, onToggle, onRemove, onDismiss, onFollow }: Props) {
  const [draft, setDraft] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const full = day.focus.length >= MAX_FOCUS;

  return (
    <section className="surface todayCard" id="today-focus" aria-labelledby="today-focus-title">
      <header className="todayCardHead">
        <span className="contextIcon">
          <Sparkles size={18} />
        </span>
        <h2 id="today-focus-title">Today’s focus</h2>
        <span className="quiet">
          {day.focus.length}/{MAX_FOCUS}
        </span>
      </header>

      <ol className="todayFocus">
        {day.focus.map((f) => (
          <li key={f.id} className={f.done ? "done" : undefined}>
            <button
              className="todayCheck"
              onClick={() => onToggle(f.id)}
              aria-pressed={f.done}
              aria-label={f.done ? `Mark “${f.text}” not done` : `Mark “${f.text}” done`}
            >
              {f.done && <Check size={14} />}
            </button>
            <span className="todayFocusText">{f.text}</span>
            {f.source !== "manual" && <span className="tag soft">{SOURCE_LABELS[f.source]}</span>}
            {f.link && (
              <button
                className="iconButton small"
                onClick={() => onFollow(f.link!)}
                aria-label={`Open source of “${f.text}”`}
              >
                <ArrowUpRight size={15} />
              </button>
            )}
            <button className="iconButton small" onClick={() => onRemove(f.id)} aria-label={`Remove “${f.text}”`}>
              <X size={15} />
            </button>
          </li>
        ))}
        {!full && (
          <li className="todayAdd">
            <form
              onSubmit={(event) => {
                event.preventDefault();
                onAdd(draft, "manual");
                setDraft("");
              }}
            >
              <label className="srOnly" htmlFor="focus-input">
                Add a focus
              </label>
              <input
                id="focus-input"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder={day.focus.length ? "Add another focus…" : "What must get done today?"}
                maxLength={160}
              />
              <button className="secondary" type="submit" disabled={!draft.trim()}>
                <Plus size={15} /> Add
              </button>
            </form>
          </li>
        )}
      </ol>

      {groups.length > 0 && (
        <div className="todaySuggest">
          <h3>Suggestions</h3>
          {groups.map((g) => {
            const open = expanded[g.id];
            return (
              <div key={g.id} className="todayGroup">
                <h4>{g.title}</h4>
                <ul>
                  {(open ? g.items : g.items.slice(0, PREVIEW)).map((s) => (
                    <li key={s.key}>
                      <button
                        className="todayPlus"
                        onClick={() => onAdd(s.text, s.source, s.link)}
                        disabled={full}
                        aria-label={`Add “${s.text}” to focus`}
                        title={full ? "Focus is full" : "Add to focus"}
                      >
                        <Plus size={15} />
                      </button>
                      <span className="todaySuggestText">{s.text}</span>
                      {s.detail && <span className="tag soft">{s.detail}</span>}
                      <button
                        className="todayDismiss"
                        onClick={() => onDismiss(s.key)}
                        aria-label={`Hide “${s.text}” for today`}
                        title="Hide for today"
                      >
                        <X size={14} />
                      </button>
                    </li>
                  ))}
                </ul>
                {g.items.length > PREVIEW && (
                  <button className="textButton" onClick={() => setExpanded((e) => ({ ...e, [g.id]: !open }))}>
                    {open ? "Show less" : `Show all (${g.items.length})`}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
