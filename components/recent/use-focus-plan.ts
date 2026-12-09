"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client/api";
import { STORAGE_KEYS, store } from "@/lib/client/browser";
import { isoDay, parseDay } from "@/lib/shared/format";
import { FocusPlan, KEEP_DAYS, type Day } from "./focus-plan";

/* The focus plan, loaded from and saved to /api/focus (SQLite, see lib/server/focus.ts). Only today's day
 * changes, so only that day is sent, and only when it differs from what was last saved. Days saved in this
 * browser's localStorage by older versions are moved over once, when the server has none. */

type Loaded = { days: Record<string, Day>; empty: boolean };

export function useFocusPlan(todayIso: string, onError: (message: string) => void) {
  const [plan, setPlan] = useState<FocusPlan | null>(null);
  const saved = useRef(new Map<string, string>());

  useEffect(() => {
    if (!todayIso || plan) return;
    const from = isoDay(new Date(parseDay(todayIso).getTime() - KEEP_DAYS * 86_400_000));
    (async () => {
      let loaded = await api.get<Loaded>("/api/focus", { from });
      const legacy = store.json<{ days?: Record<string, Day> }>(STORAGE_KEYS.todayFocus, {}).days;
      if (loaded.empty && legacy && Object.keys(legacy).length) {
        await api.put("/api/focus", { days: legacy, imported: true });
        loaded = await api.get<Loaded>("/api/focus", { from });
      }
      for (const [d, day] of Object.entries(loaded.days)) saved.current.set(d, JSON.stringify(day));
      setPlan(new FocusPlan(loaded.days));
    })().catch(() => {
      onError("Could not load today's focus.");
      setPlan(new FocusPlan());
    });
  }, [todayIso, plan, onError]);

  useEffect(() => {
    if (!plan || !todayIso || !(todayIso in plan.days)) return;
    const day = plan.day(todayIso);
    const json = JSON.stringify(day);
    if (saved.current.get(todayIso) === json) return;
    saved.current.set(todayIso, json);
    api.put("/api/focus", { date: todayIso, day }).catch(() => onError("Could not save today's focus."));
  }, [plan, todayIso, onError]);

  const change = (fn: (p: FocusPlan) => FocusPlan) => setPlan((p) => (p ? fn(p) : p));
  return { plan, change };
}
