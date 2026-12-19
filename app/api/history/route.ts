import { config } from "@/lib/config";
import { HttpError, localRoute } from "@/lib/server/core/http";
import { projectHistory } from "@/lib/server/history";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/history?project=<id|other>[&refresh=1]: the project's day-by-day history. */
export const GET = localRoute(
  (_, params) => {
    const id = params.get("project") ?? "";
    if (!config.hasProjectOrOther(id)) throw new HttpError(400, "Unknown project.");
    return projectHistory.build(id, params.has("refresh"));
  },
  { fallback: "Could not build the project history." },
);
