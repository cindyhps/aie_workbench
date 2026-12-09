import { HttpError, localRoute } from "@/lib/server/core/http";
import { checkpointStore, type CheckpointMap } from "@/lib/server/checkpoints";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/checkpoints: `{ notes, noteAt }` keyed by PR number. */
export const GET = localRoute(() => checkpointStore.all(), { fallback: "Could not read checkpoints." });

/** PUT /api/checkpoints: `{ pr, note }` saves one note; `{ notes, noteAt, imported: true }` moves notes over
 * from localStorage. */
export const PUT = localRoute(
  async (request) => {
    const body = (await request.json().catch(() => null)) as
      ({ pr?: number; note?: string; imported?: boolean } & Partial<CheckpointMap>) | null;
    if (!body) throw new HttpError(400, "Send JSON.");
    if (body.imported) return { added: checkpointStore.importAll(body) };
    checkpointStore.save(body.pr, body.note);
    return { ok: true };
  },
  { write: true, fallback: "Could not save the checkpoint." },
);
