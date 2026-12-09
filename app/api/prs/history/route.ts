import { localRoute } from "@/lib/server/core/http";
import { prHistory } from "@/lib/server/pr-history";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/prs/history?repo=owner/name&number=12&limit=: newest PR status changes first. */
export const GET = localRoute(
  (_request, params) => ({
    lines: prHistory.list({
      repo: params.get("repo"),
      number: Number(params.get("number")) || null,
      limit: Number(params.get("limit")) || undefined,
    }),
  }),
  { fallback: "Could not read the PR history." },
);
