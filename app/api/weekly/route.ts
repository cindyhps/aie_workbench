import { localRoute } from "@/lib/server/core/http";
import { weeklyReports } from "@/lib/server/weekly";
import { weekOf } from "@/lib/shared/runs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/weekly[?date=YYYY-MM-DD]: the report week containing that day (default today) and its report. */
export const GET = localRoute(
  (_request, params) => {
    const date = params.get("date");
    const week = weekOf(date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined);
    return { week, report: weeklyReports.get(week), weeks: weeklyReports.weeks() };
  },
  { fallback: "Could not read the weekly report." },
);
