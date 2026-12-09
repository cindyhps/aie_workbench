import { HttpError, localRoute } from "@/lib/server/core/http";
import { revealInFileManager } from "@/lib/server/core/reveal";
import { weeklyReports } from "@/lib/server/weekly";
import { weekOf } from "@/lib/shared/runs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/weekly/reveal?date=YYYY-MM-DD: shows that week's report in the file manager. */
export const POST = localRoute(
  async (_request, params) => {
    const date = params.get("date");
    const report = weeklyReports.get(weekOf(date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined));
    if (!report) throw new HttpError(404, "This week's report has not been generated yet.");
    if (!(await revealInFileManager(report.file))) throw new HttpError(500, "Could not open the file manager.");
    return { shown: report.file };
  },
  { write: true, fallback: "Could not open the file manager." },
);
