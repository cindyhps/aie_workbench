import { statSync } from "node:fs";
import { join } from "node:path";
import type { CalendarData } from "../shared/types";
import { Command } from "./core/command";
import { orIfMissing, readTextOr } from "./core/files";
import { env } from "./env";

/**
 * The cached Google Calendar: <dataDir>/calendar/events.json, written by `journal.py calendar-save` when
 * the daily-update sync runs. Workbench only reads it, and can ask the sync service to run now.
 */
export class CalendarRepository {
  private static readonly MAX_BYTES = 4 * 1024 * 1024;
  constructor(
    readonly file = join(env.dataDir, "calendar", "events.json"),
    private readonly service = env.syncService,
  ) {}

  read(): CalendarData {
    const empty: CalendarData = { syncedAt: null, events: [] };
    if (orIfMissing(() => statSync(this.file).size, 0) > CalendarRepository.MAX_BYTES) return empty;
    const text = readTextOr(this.file, null, CalendarRepository.MAX_BYTES);
    if (text === null) return empty;
    const data = JSON.parse(text);
    return {
      syncedAt: typeof data.syncedAt === "string" ? data.syncedAt : null,
      events: Array.isArray(data.events) ? data.events : [],
    };
  }

  /** Starts the systemd user service without waiting for it. It reads Google and refreshes local files only. */
  async startSync(): Promise<boolean> {
    const { code } = await new Command("systemctl", 10_000).run(["--user", "start", "--no-block", this.service]);
    return code === 0;
  }
}

export const calendar = new CalendarRepository();
