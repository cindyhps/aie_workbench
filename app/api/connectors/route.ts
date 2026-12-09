import { localRoute } from "@/lib/server/core/http";
import { connectorMonitor } from "@/lib/server/connectors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/connectors: current states. Reading also keeps the history going: a stale check restarts in the background. */
export const GET = localRoute(() => {
  connectorMonitor.checkIfStale();
  return connectorMonitor.payload();
});

/** POST /api/connectors: check every connector now and return the result. */
export const POST = localRoute(
  async () => {
    await connectorMonitor.checkAll();
    return connectorMonitor.payload();
  },
  { write: true, fallback: "The connector check failed." },
);
