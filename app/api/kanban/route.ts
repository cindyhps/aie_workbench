import { HttpError, localRoute } from "@/lib/server/core/http";
import { kanbanStore } from "@/lib/server/kanban";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/kanban: the saved board (`board: null` before the first save). */
export const GET = localRoute(() => kanbanStore.load(), { fallback: "Could not read the Kanban board." });

/** PUT /api/kanban: save the whole board. Body `{ board, base, imported? }`: `base` is the `updatedAt` the
 * page last loaded or saved (409 when another tab saved since); `imported` marks the one-time move from
 * the browser's localStorage. */
export const PUT = localRoute(
  async (request) => {
    const body = (await request.json().catch(() => null)) as {
      board?: unknown;
      base?: string | null;
      imported?: boolean;
    } | null;
    if (!body) throw new HttpError(400, "Send the board as JSON.");
    return kanbanStore.save(body.board, { base: body.base ?? null, imported: body.imported === true });
  },
  { write: true, fallback: "Could not save the Kanban board." },
);
