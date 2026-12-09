import { localRoute } from "@/lib/server/core/http";
import { journal } from "@/lib/server/journal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/journal: every journal entry, newest first. */
export const GET = localRoute(() => ({ entries: journal.list(), dir: journal.dir }), {
  fallback: "Could not read the journal.",
});
