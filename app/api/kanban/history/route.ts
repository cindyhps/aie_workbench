import { localRoute } from "@/lib/server/core/http";
import { kanbanStore } from "@/lib/server/kanban";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/kanban/history?project=&limit=: newest Kanban change lines first. */
export const GET = localRoute(
  (_request, params) => ({
    lines: kanbanStore.history({ project: params.get("project"), limit: Number(params.get("limit")) || undefined }),
  }),
  { fallback: "Could not read the Kanban history." },
);
