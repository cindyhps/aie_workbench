import { HttpError, localRoute } from "@/lib/server/core/http";
import { focusStore } from "@/lib/server/focus";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/focus?from=YYYY-MM-DD: saved focus days from that date on, plus `empty` (nothing saved yet). */
export const GET = localRoute((_request, params) => ({
  days: focusStore.days(params.get("from") ?? "0000-01-01"),
  empty: focusStore.empty,
}));

/** PUT /api/focus: `{ date, day }` saves one day; `{ days, imported: true }` moves days over from localStorage. */
export const PUT = localRoute(
  async (request) => {
    const body = (await request.json().catch(() => null)) as {
      date?: string;
      day?: unknown;
      days?: unknown;
      imported?: boolean;
    } | null;
    if (!body) throw new HttpError(400, "Send JSON.");
    if (body.imported) return { added: focusStore.importDays(body.days) };
    focusStore.saveDay(body.date, body.day);
    return { ok: true };
  },
  { write: true, fallback: "Could not save the focus list." },
);
