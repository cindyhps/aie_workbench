import { localRoute } from "@/lib/server/core/http";
import { docLinks } from "@/lib/server/journal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/links: document links found in the journal, for matching Kanban cards to docs. */
export const GET = localRoute(() => ({ links: docLinks.list() }), { fallback: "Could not read the journal." });
