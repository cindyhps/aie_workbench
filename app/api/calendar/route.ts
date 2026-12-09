import { calendar } from "@/lib/server/calendar";
import { HttpError, localRoute } from "@/lib/server/core/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/calendar: the cached calendar events. */
export const GET = localRoute(() => calendar.read(), { fallback: "The calendar file could not be read." });

/** POST /api/calendar: "Sync now". Starts the sync service, which refreshes the calendar and journal files. */
export const POST = localRoute(
  async () => {
    if (!(await calendar.startSync()))
      throw new HttpError(500, "Could not start the sync service. Is it installed? See README → Calendar sync.");
    return { started: true };
  },
  { write: true },
);
