import { config } from "@/lib/config";
import { HttpError, localRoute } from "@/lib/server/core/http";
import { github } from "@/lib/server/github";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/prs?project=<id>[&refresh=1]: open PRs in the project's repository (all projects on it share the list). */
export const GET = localRoute(async (_, params) => {
  const project = config.findProject(params.get("project"));
  try {
    return { ...(await github.openPullRequests(project.repo, params.has("refresh"))), project: project.id };
  } catch (error) {
    /* gh's own message ("not logged in", "rate limit") tells the user what to fix. */
    throw new HttpError(502, error instanceof Error ? error.message : "Could not read pull requests.");
  }
});
