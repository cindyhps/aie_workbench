import { localRoute } from "@/lib/server/core/http";
import { prFlows } from "@/lib/server/pr-flows";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const target = (params: URLSearchParams) => [params.get("repo") ?? "", Number(params.get("number"))] as const;

/** GET /api/pr-flow?repo=owner/name&number=12: the saved diagram and walkthrough, or the run in progress. */
export const GET = localRoute((_request, params) => ({ flow: prFlows.get(...target(params)) }), {
  fallback: "Could not read the diagram.",
});

/** POST /api/pr-flow?repo=owner/name&number=12: draws the PR's flow in the background. 409 while busy. */
export const POST = localRoute((_request, params) => ({ flow: prFlows.start(...target(params)) }), {
  write: true,
  fallback: "Could not start the diagram.",
});
