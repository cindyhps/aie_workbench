"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarDays, Circle, GitPullRequest, ListTodo, Plus } from "lucide-react";
import { config } from "@/lib/config";
import { isoDay } from "@/lib/shared/format";
import type { Board } from "@/lib/shared/kanban";
import type { CalendarEvent, TodayJournal, TodaySession } from "@/lib/shared/types";
import { api } from "@/lib/client/api";
import type { RecentPr } from "@/lib/client/pr-workspace";
import Agenda from "./agenda";
import ContinueCard from "./continue-card";
import FocusCard from "./focus-card";
import { MAX_FOCUS, type ActiveTask, type Link, type Source } from "./focus-plan";
import LatestPrsCard from "./latest-prs-card";
import { useCalendar } from "./use-calendar";
import { useFocusPlan } from "./use-focus-plan";

/* Recent page: greeting, agenda, "Continue from last time", today's focus with suggestions, and the latest
 * PRs. The focus list is saved per day on the server (see use-focus-plan.ts). */

type Props = {
  live: boolean;
  loading: boolean;
  recentPrs: RecentPr[];
  checkpoint: { pr: number; note: string } | null;
  onOpenPr: (n: number, project?: string) => void;
  onGo: (view: string) => void;
  onNewTask: () => void;
  onToast: (message: string) => void;
};

type Continue = { journal: TodayJournal | null; sessions: TodaySession[] };

/** Kanban cards in progress or in review, from the saved board. */
async function loadActiveTasks(): Promise<ActiveTask[]> {
  const { board } = await api.get<{ board: Board | null }>("/api/kanban");
  return (["inProgress", "inReview"] as const).flatMap((column) =>
    (board?.cols[column] ?? []).map((task) => ({ id: task.id, title: task.title, project: task.project, column })),
  );
}

const eventDay = (e: CalendarEvent) => (e.allDay ? e.start.slice(0, 10) : isoDay(new Date(e.start)));
const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

function greeting(hour: number) {
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

export default function RecentPage({
  live,
  loading,
  recentPrs,
  checkpoint,
  onOpenPr,
  onGo,
  onNewTask,
  onToast,
}: Props) {
  /* The clock and saved state are read after mount, so the server render and the first client render match. */
  const [now, setNow] = useState<Date | null>(null);
  const [tasks, setTasks] = useState<ActiveTask[]>([]);
  const [data, setData] = useState<Continue | null>(null);
  const todayIso = now ? isoDay(now) : "";
  const { calendar, syncing, sync } = useCalendar(todayIso, onToast);
  const { plan, change } = useFocusPlan(todayIso, onToast);

  useEffect(() => {
    setNow(new Date());
    loadActiveTasks()
      .then(setTasks)
      .catch(() => {});
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!todayIso) return;
    api
      .get<Continue>("/api/today", { date: todayIso })
      .then(setData)
      .catch(() => {});
  }, [todayIso]);

  const day = plan?.day(todayIso) ?? { focus: [], dismissed: [] };
  const groups = useMemo(
    () => plan?.suggestions(todayIso, { tasks, journal: data?.journal ?? null, recentPrs }) ?? [],
    [plan, todayIso, tasks, data, recentPrs],
  );
  const meetings = useMemo(
    () => (calendar?.events ?? []).filter((e) => eventDay(e) === todayIso && e.response !== "declined").length,
    [calendar, todayIso],
  );

  function add(text: string, source: Source, link?: Link) {
    const clean = text.trim();
    if (!clean) return;
    if (day.focus.length >= MAX_FOCUS) return onToast("Focus is full. Finish or remove one first.");
    change((p) => p.add(todayIso, clean, source, link));
  }
  const follow = (link: Link) => ("pr" in link ? onOpenPr(link.pr, link.project) : onGo(link.view));

  const done = day.focus.filter((f) => f.done).length;
  const nowMs = now?.getTime() ?? 0;

  return (
    <div className="today">
      <section className="todayHead" aria-labelledby="today-title">
        <div>
          <div className="date">
            {now ? now.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }) : " "}
          </div>
          <h1 id="today-title">
            {greeting(now?.getHours() ?? 9)}, <em>{config.user.greetingName}.</em>
          </h1>
          <div className="todayStatus">
            <button onClick={() => jump("today-focus")}>
              <ListTodo size={15} />
              {day.focus.length ? `${done}/${day.focus.length} focus done` : "No focus set"}
            </button>
            <button onClick={() => jump("agenda-title")}>
              <CalendarDays size={15} />
              {syncing && !calendar?.syncedAt
                ? "Syncing calendar…"
                : calendar?.syncedAt
                  ? `${meetings} ${meetings === 1 ? "meeting" : "meetings"}`
                  : "Calendar not synced"}
            </button>
            <button onClick={() => jump("today-prs")}>
              <GitPullRequest size={15} />
              {live ? "Latest PRs" : loading ? "Loading PRs…" : "GitHub unavailable"}
            </button>
            {live && (
              <span className="todayProject">
                <Circle size={6} fill="currentColor" />
                All projects · live from GitHub
              </span>
            )}
          </div>
        </div>
        <button className="primary" onClick={onNewTask}>
          <Plus size={17} /> New task
        </button>
      </section>

      {now && <Agenda calendar={calendar} syncing={syncing} onSync={sync} now={now} />}

      <ContinueCard
        data={data}
        checkpoint={checkpoint}
        nowMs={nowMs}
        onOpenPr={(n) => onOpenPr(n)}
        onOpenUpdates={() => onGo("Updates")}
      />

      <FocusCard
        day={day}
        groups={groups}
        onAdd={add}
        onToggle={(id) => change((p) => p.toggle(todayIso, id))}
        onRemove={(id) => change((p) => p.remove(todayIso, id))}
        onDismiss={(key) => change((p) => p.dismiss(todayIso, key))}
        onFollow={follow}
      />

      <LatestPrsCard
        prs={recentPrs}
        live={live}
        loading={loading}
        nowMs={nowMs}
        onOpenPr={onOpenPr}
        onShowAll={() => onGo("Develop")}
      />
    </div>
  );
}
