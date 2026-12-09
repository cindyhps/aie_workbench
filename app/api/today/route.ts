import { HttpError, localRoute } from "@/lib/server/core/http";
import { sessionLogs } from "@/lib/server/sessions";
import { lastJournal } from "@/lib/server/today";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/today?date=YYYY-MM-DD: the last journal day before `date` and the latest Claude Code sessions. */
export const GET = localRoute(
  (_, params) => {
    const date = params.get("date") ?? "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new HttpError(400, "Pass ?date=YYYY-MM-DD.");
    return { journal: lastJournal.before(date), sessions: sessionLogs.recent(3) };
  },
  { fallback: "Could not read the journal or session logs." },
);
