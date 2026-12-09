"use client";

import { useEffect, useState } from "react";
import { isoDay } from "@/lib/shared/format";
import type { CalendarData } from "@/lib/shared/types";
import { api } from "@/lib/client/api";
import { STORAGE_KEYS, store } from "@/lib/client/browser";

/** After "Sync now", re-read the calendar every SYNC_POLL_MS for up to SYNC_WAIT_MS. */
const SYNC_POLL_MS = 15_000;
const SYNC_WAIT_MS = 3 * 60_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The cached Google Calendar events, and `sync()` to refresh them. Syncing starts the daily-update sync
 * service, then re-reads the cache until it changes or three minutes pass. It also runs by itself once a day,
 * when the cache is not from today (`todayIso` is "" until the page knows the date).
 */
export function useCalendar(todayIso: string, onToast: (message: string) => void) {
  const [calendar, setCalendar] = useState<CalendarData | null>(null);
  const [syncing, setSyncing] = useState(false);

  async function load() {
    try {
      const body = await api.get<CalendarData>("/api/calendar");
      setCalendar(body);
      return body;
    } catch {
      return null;
    }
  }

  /** `auto`: a background sync, which stays quiet. */
  async function sync(before: string | null = calendar?.syncedAt ?? null, auto = false) {
    const notify = (message: string) => {
      if (!auto) onToast(message);
    };
    setSyncing(true);
    try {
      try {
        await api.post("/api/calendar", "Could not start the sync.");
      } catch (error) {
        notify(error instanceof Error ? error.message : "Could not start the sync.");
        return;
      }
      notify("Calendar sync started. It takes about a minute.");
      const until = Date.now() + SYNC_WAIT_MS;
      while (Date.now() < until) {
        await sleep(SYNC_POLL_MS);
        const fresh = await load();
        if (fresh?.syncedAt && fresh.syncedAt !== before) {
          notify("Calendar updated");
          return;
        }
      }
      notify("Sync finished without new calendar data. Check that the Google Calendar connector is connected.");
    } catch {
      notify("Could not start the sync.");
    } finally {
      setSyncing(false);
    }
  }

  useEffect(() => {
    if (!todayIso) return;
    load().then((cal) => {
      if (!cal) return;
      const fresh = cal.syncedAt && isoDay(new Date(cal.syncedAt)) === todayIso;
      if (fresh || store.text(STORAGE_KEYS.calendarAutoSync) === todayIso) return;
      store.setText(STORAGE_KEYS.calendarAutoSync, todayIso);
      sync(cal.syncedAt, true);
    });
  }, [todayIso]);

  return { calendar, syncing, sync: () => sync() };
}
