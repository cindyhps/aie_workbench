import { HttpError, localRoute } from "@/lib/server/core/http";
import { skillRunner } from "@/lib/server/skill-runs";
import { RUN_KINDS, type RunKind } from "@/lib/shared/runs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/runs: the latest Sync, Draft today, and Weekly report run. */
export const GET = localRoute(() => ({ runs: skillRunner.latest() }), { fallback: "Could not read the runs." });

/** POST /api/runs?kind=sync|daily|weekly: starts that skill in the background. 409 while it already runs. */
export const POST = localRoute(
  (_request, params) => {
    const kind = params.get("kind") as RunKind;
    if (!RUN_KINDS.includes(kind)) throw new HttpError(400, "Unknown run.");
    return { run: skillRunner.start(kind) };
  },
  { write: true, fallback: "Could not start the run." },
);
