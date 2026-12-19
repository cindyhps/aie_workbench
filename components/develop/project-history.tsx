"use client";

import { useEffect, useState } from "react";
import {
  BookOpen,
  ChevronDown,
  ExternalLink,
  GitMerge,
  GitPullRequest,
  GitPullRequestClosed,
  RefreshCw,
  Terminal,
} from "lucide-react";
import { config, OTHER, projects } from "@/lib/config";
import { clock, dayLabel, minutesLabel } from "@/lib/shared/format";
import type { HistoryItem, HistoryStats, ProjectHistory as History } from "@/lib/shared/types";
import { api, messageOf } from "@/lib/client/api";
import { Segmented } from "../ui/segmented";

/* Day-by-day progress for one project, or all of them: my PRs (opened, merged, closed), Claude Code sessions
 * tied to the project, and journal lines that mention it. The project comes from the Develop page picker. */

type Tagged = HistoryItem & { project?: string };
type Merged = {
  key: string;
  days: { date: string; items: Tagged[] }[];
  errors: string[];
  stats: HistoryStats;
  windowDays: number;
};

/** Days shown per "Show earlier days" step. */
const PAGE = 10;
const FILTER_LABELS = { all: "All", pr: "PRs", session: "Sessions", journal: "Journal" } as const;
type Filter = keyof typeof FILTER_LABELS;
const FILTERS = Object.keys(FILTER_LABELS) as Filter[];
/** Sessions longer than this were resumed across days; their length says nothing about the work. */
const MAX_SESSION_MIN = 8 * 60;

/** "All projects" merges each project's history; a session or PR event matching two projects is shown once. */
function merge(key: string, parts: History[]): Merged {
  const byDay = new Map<string, Tagged[]>();
  const seen = new Set<string>();
  const once = (id: string) => !seen.has(id) && !!seen.add(id);
  for (const h of parts)
    for (const d of h.days)
      for (const item of d.items) {
        if (item.kind === "session" && !once(`${item.start}|${item.folder}`)) continue;
        if (item.kind === "pr" && !once(`${item.url}|${item.event}`)) continue;
        byDay.set(d.date, [...(byDay.get(d.date) ?? []), parts.length > 1 ? { ...item, project: h.project } : item]);
      }
  const days = [...byDay.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, items]) => ({
      date,
      items: items.sort((a, b) =>
        a.kind === "journal" && b.kind !== "journal"
          ? -1
          : b.kind === "journal" && a.kind !== "journal"
            ? 1
            : b.at.localeCompare(a.at),
      ),
    }));
  const sum = (k: "open" | "merged") => parts.reduce((n, h) => n + h.stats[k], 0);
  return {
    key,
    days,
    errors: [...new Set(parts.flatMap((h) => h.errors))],
    windowDays: parts[0]?.windowDays ?? 60,
    stats: {
      open: sum("open"),
      merged: sum("merged"),
      sessions: days.reduce((n, d) => n + d.items.filter((i) => i.kind === "session").length, 0),
      journalDays: days.filter((d) => d.items.some((i) => i.kind === "journal")).length,
    },
  };
}

function sessionLength(start: string, end: string) {
  const m = Math.round((Date.parse(end) - Date.parse(start)) / 60_000);
  return m < 1 || m > MAX_SESSION_MIN ? "" : minutesLabel(m);
}

function Item({ item }: { item: Tagged }) {
  const tag = item.project && <span className="historyProject">{config.projectName(item.project, "short")}</span>;
  if (item.kind === "pr") {
    const Icon = item.event === "merged" ? GitMerge : item.event === "closed" ? GitPullRequestClosed : GitPullRequest;
    const verb = { opened: "Opened", merged: "Merged", closed: "Closed" }[item.event];
    return (
      <li className={`historyItem pr ${item.event}`}>
        <span className="historyIcon">
          <Icon size={15} />
        </span>
        <div className="historyBody">
          <span className="historyLine">
            {tag}
            <strong>
              {verb} #{item.number}
            </strong>{" "}
            {item.title}
          </span>
          <span className="historyMeta">
            {clock(item.at)}
            {item.event === "opened" && item.open ? " · still open" : ""}
          </span>
        </div>
        <a
          className="iconButton small"
          href={item.url}
          target="_blank"
          rel="noreferrer"
          aria-label={`Open PR #${item.number} on GitHub`}
          title="Open on GitHub"
        >
          <ExternalLink size={14} />
        </a>
      </li>
    );
  }
  if (item.kind === "session") {
    const length = sessionLength(item.start, item.at);
    return (
      <li className="historyItem session">
        <span className="historyIcon">
          <Terminal size={15} />
        </span>
        <div className="historyBody">
          <span className="historyLine">
            {tag}
            <strong>Claude session</strong> “{item.first}”
          </span>
          {item.last && item.last !== item.first && <span className="historyLast">Last: “{item.last}”</span>}
          <span className="historyMeta">
            {clock(item.start)}
            {length ? ` · ${length}` : ""} · {item.prompts} {item.prompts === 1 ? "prompt" : "prompts"} · {item.folder}
          </span>
        </div>
      </li>
    );
  }
  return (
    <li className="historyItem historyJournal">
      <span className="historyIcon">
        <BookOpen size={15} />
      </span>
      <div className="historyBody">
        <span className="historyLine">
          {tag}
          <strong>Journal</strong>
        </span>
        <ul className="historyNotes">
          {item.lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </div>
    </li>
  );
}

export default function ProjectHistory({ project }: { project: string }) {
  const [data, setData] = useState<Merged | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [filter, setFilter] = useState<Filter>("all");

  async function load(refresh = false) {
    setLoading(true);
    setError("");
    const ids = project === "all" ? [...projects.map((p) => p.id), OTHER.id] : [project];
    try {
      const parts = await Promise.all(
        ids.map((id) =>
          api.get<History>("/api/history", { project: id, refresh }, "Could not load the project history."),
        ),
      );
      setData(merge(project, parts));
    } catch (err) {
      setError(messageOf(err, "Could not load the project history."));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    setData(null);
    setShown(PAGE);
    load();
  }, [project]);

  /* Ignore a response that arrives after the picker moved on to another project. */
  const current = data?.key === project ? data : null;
  const days = (current?.days ?? [])
    .map((d) => ({ ...d, items: filter === "all" ? d.items : d.items.filter((i) => i.kind === filter) }))
    .filter((d) => d.items.length);
  const stats = current?.stats ?? null;
  const name = project === "all" ? "all projects" : config.projectName(project);
  const windowDays = current?.windowDays ?? 60;

  return (
    <section className="surface history" aria-labelledby="history-title">
      <div className="sectionHead">
        <div>
          <h2 id="history-title">Project history</h2>
          <p>
            {project === OTHER.id
              ? "Work outside the configured projects, from Claude Code sessions and journal lines no project claims"
              : `Work progress for ${name} from your PRs, Claude Code sessions, and journal`}{" "}
            · last {windowDays} days
          </p>
        </div>
        <button
          className="iconButton"
          onClick={() => load(true)}
          disabled={loading}
          aria-label="Refresh history"
          title="Refresh history"
        >
          <RefreshCw size={16} className={loading ? "spin" : undefined} />
        </button>
      </div>

      {stats && (
        <div className="historyStats">
          <span>
            <b>{stats.open}</b> open PRs
          </span>
          <span>
            <b>{stats.merged}</b> merged
          </span>
          <span>
            <b>{stats.sessions}</b> Claude sessions
          </span>
          <span>
            <b>{stats.journalDays}</b> journal days
          </span>
          <Segmented
            label="Show"
            compact
            options={FILTERS}
            value={filter}
            onChange={(k) => {
              setFilter(k);
              setShown(PAGE);
            }}
            render={(k) => FILTER_LABELS[k]}
          />
        </div>
      )}
      {error && <p className="stackNotice">{error}</p>}
      {current?.errors.map((e) => (
        <p key={e} className="stackNotice">
          {e}
        </p>
      ))}
      {!stats && !error && <p className="graphEmpty">Reading history…</p>}
      {stats && !days.length && (
        <p className="graphEmpty">Nothing recorded for this project in the last {windowDays} days.</p>
      )}

      <ol className="historyDays">
        {days.slice(0, shown).map((d) => (
          <li key={d.date} className="historyDay">
            <h3>{dayLabel(d.date)}</h3>
            <ul className="historyItems">
              {d.items.map((item, i) => (
                <Item key={i} item={item} />
              ))}
            </ul>
          </li>
        ))}
      </ol>
      {days.length > shown && (
        <button className="kMore historyMore" onClick={() => setShown(shown + PAGE)}>
          Show earlier days ({days.length - shown})<ChevronDown size={15} aria-hidden="true" />
        </button>
      )}
    </section>
  );
}
