import { HttpError, localRoute } from "@/lib/server/core/http";
import { skillCatalog } from "@/lib/server/skills";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/skills: every installed skill. GET /api/skills?name=<skill>: one skill's SKILL.md and files. */
export const GET = localRoute(
  async (_, params) => {
    const name = params.get("name");
    if (!name) return { skills: await skillCatalog.list(), dir: skillCatalog.dir };
    const skill = skillCatalog.read(name);
    if (!skill) throw new HttpError(404, "Skill not found.");
    return skill;
  },
  { fallback: "Could not read the skills folder." },
);
