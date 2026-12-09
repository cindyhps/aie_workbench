"use client";

import { useEffect, useRef, useState } from "react";
import type { Run, RunKind } from "@/lib/shared/runs";
import { api, messageOf } from "@/lib/client/api";

type Runs = Record<RunKind, Run | null>;

/** While a run is going, its status is re-read every POLL_MS. */
const POLL_MS = 4_000;

const STARTED: Record<RunKind, string> = {
  sync: "Syncing with the Google Doc and calendar. It takes a minute or two.",
  daily: "Drafting today's update. It takes a minute or two.",
  weekly: "Summarizing this week. It takes a few minutes.",
};

/**
 * The skill runs started from the Updates page (Sync, Draft today, Weekly report). `start()` asks the server
 * to run one; while any is running the status is polled, and `onFinish` is called once per finished run.
 */
export function useSkillRuns(onFinish: (run: Run) => void, onToast: (message: string) => void) {
  const [runs, setRuns] = useState<Runs | null>(null);
  const finishRef = useRef(onFinish);
  finishRef.current = onFinish;
  const prev = useRef<Runs | null>(null);

  async function load() {
    try {
      const next = (await api.get<{ runs: Runs }>("/api/runs")).runs;
      /* A run that was running last time and is not now has just finished. */
      for (const run of Object.values(next))
        if (run && run.status !== "running" && prev.current?.[run.kind]?.id === run.id)
          if (prev.current[run.kind]?.status === "running") finishRef.current(run);
      prev.current = next;
      setRuns(next);
    } catch {
      /* Keep the last known state; the next poll tries again. */
    }
  }

  async function start(kind: RunKind) {
    try {
      const { run } = await api.post<{ run: Run }>("/api/runs", "Could not start it.", { kind });
      prev.current = { ...(prev.current ?? { sync: null, daily: null, weekly: null }), [kind]: run };
      setRuns(prev.current);
      onToast(STARTED[kind]);
    } catch (error) {
      onToast(messageOf(error, "Could not start it."));
    }
  }

  const anyRunning = !!runs && Object.values(runs).some((r) => r?.status === "running");
  useEffect(() => {
    load();
  }, []);
  useEffect(() => {
    if (!anyRunning) return;
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [anyRunning]);

  const isRunning = (kind: RunKind) => runs?.[kind]?.status === "running";
  return { runs, start, isRunning };
}
