import { HttpError, localRoute } from "@/lib/server/core/http";
import { projectConfig, type NewProject } from "@/lib/server/project-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/projects: adds a project to config/workbench.json. Body: NewProject. `rebuild` is true when the
 * running app is a production build, which only shows the project after a rebuild and restart. */
export const POST = localRoute(
  async (request) => {
    const body = (await request.json().catch(() => null)) as Partial<NewProject> | null;
    if (!body) throw new HttpError(400, "Send the project as JSON.");
    return { project: projectConfig.add(body), rebuild: process.env.NODE_ENV === "production" };
  },
  { write: true, fallback: "Could not save the project." },
);
