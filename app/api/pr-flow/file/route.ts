import { HttpError, localRoute } from "@/lib/server/core/http";
import { prFlows } from "@/lib/server/pr-flows";
import type { PrFlowFile } from "@/lib/shared/pr-flow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TYPES: Record<PrFlowFile, string> = { png: "image/png", excalidraw: "application/json" };

/** GET /api/pr-flow/file?repo=owner/name&number=12&type=png|excalidraw: the saved diagram image or scene. */
export const GET = localRoute(
  (_request, params) => {
    const repo = params.get("repo") ?? "";
    const number = Number(params.get("number"));
    const type = params.get("type") as PrFlowFile;
    if (!Object.hasOwn(TYPES, type)) throw new HttpError(400, "Unknown file type.");
    const data = prFlows.file(repo, number, type);
    if (!data) throw new HttpError(404, "No diagram saved yet.");
    const headers: Record<string, string> = { "Content-Type": TYPES[type], "Cache-Control": "no-store" };
    if (type === "excalidraw")
      headers["Content-Disposition"] = `attachment; filename="${repo.replace("/", "-")}-pr-${number}.excalidraw"`;
    return new Response(new Uint8Array(data), { headers });
  },
  { fallback: "Could not read the diagram." },
);
