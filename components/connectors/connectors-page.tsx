"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarDays, Clipboard, ExternalLink, GitBranch, HardDrive, Mail, Plug, RefreshCw, X } from "lucide-react";
import type { ConnectorState, ConnectorsPayload as Payload } from "@/lib/shared/types";
import { compactDuration } from "@/lib/shared/format";
import { api, messageOf } from "@/lib/client/api";

/* Connectors page: whether each linked account (claude.ai connectors, gh, MCP servers) works, with a
 * history of checks. Connect buttons open the provider's sign-in, then watch until the link comes up.
 * The list itself is defined in lib/server/connectors.ts. */

const icons: Record<string, typeof Plug> = {
  "google-calendar": CalendarDays,
  gmail: Mail,
  "google-drive": HardDrive,
  github: GitBranch,
};
const label = { ok: "Connected", auth: "Needs sign-in", error: "Error", missing: "Not set up" } as const;
/** After a Connect click, re-check every WATCH_EVERY_MS for up to WATCH_MS. */
const WATCH_MS = 3 * 60_000;
const WATCH_EVERY_MS = 10_000;

const ago = (iso: string | null | undefined, now: number) => (iso ? compactDuration(now - Date.parse(iso)) : "");

export default function ConnectorsPage({ onToast }: { onToast: (message: string) => void }) {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [watching, setWatching] = useState<Record<string, number>>({});
  const [now, setNow] = useState(() => Date.now());
  const busyRef = useRef(false);

  const load = useCallback(async (check = false) => {
    if (check) {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
    }
    try {
      const body = check
        ? await api.post<Payload>("/api/connectors", "Could not read connectors.")
        : await api.get<Payload>("/api/connectors", undefined, "Could not read connectors.");
      setData(body);
      setError("");
      return body;
    } catch (err) {
      setError(messageOf(err, "Could not read connectors."));
    } finally {
      if (check) {
        busyRef.current = false;
        setBusy(false);
      }
      setNow(Date.now());
    }
  }, []);

  /* Poll quietly; faster while a background check is running. */
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    const t = setTimeout(() => load(), data?.checking ? 3000 : 60_000);
    return () => clearTimeout(t);
  }, [data, load]);

  /* While waiting for a sign-in, re-check every 10s until it works or three minutes pass. */
  const watchIds = Object.keys(watching).join(",");
  useEffect(() => {
    if (!watchIds) return;
    const t = setInterval(async () => {
      const body = await load(true);
      setWatching((w) => {
        const next = { ...w };
        for (const id of Object.keys(next)) {
          const state = body?.connectors.find((c) => c.id === id);
          if (state?.last?.status === "ok") {
            delete next[id];
            onToast(`${state.name} connected`);
          } else if (Date.now() > next[id]) {
            delete next[id];
            onToast(`Still not connected: ${state?.name ?? id}`);
          }
        }
        return next;
      });
    }, WATCH_EVERY_MS);
    return () => clearInterval(t);
  }, [watchIds, load, onToast]);

  async function connect(c: ConnectorState) {
    if (c.connect.kind === "url") window.open(c.connect.url, "_blank", "noopener");
    else {
      try {
        await navigator.clipboard.writeText(c.connect.command);
        onToast("Command copied, run it in a terminal");
      } catch {
        onToast(`Run: ${c.connect.command}`);
      } /* no clipboard: show the command instead */
    }
    setWatching((w) => ({ ...w, [c.id]: Date.now() + WATCH_MS }));
  }
  const stopWatching = (id: string) =>
    setWatching((w) => {
      const next = { ...w };
      delete next[id];
      return next;
    });

  const list = data?.connectors ?? [];
  const up = list.filter((c) => c.last?.status === "ok").length;
  const checked = list.some((c) => c.last);

  return (
    <div className="connectors">
      <section className="connectorsBar surface">
        <span className="contextIcon">
          <Plug size={18} />
        </span>
        <div>
          <strong>{!data ? "Loading…" : checked ? `${up} of ${list.length} connected` : "Not checked yet"}</strong>
          <p>
            Checked automatically every {data?.autoCheckMinutes ?? 15} minutes while Workbench is open. Each check is
            kept, so the history shows whether a connection stays up.
          </p>
        </div>
        <button className="primary" onClick={() => load(true)} disabled={busy || data?.checking}>
          <RefreshCw size={16} className={busy || data?.checking ? "spin" : undefined} />
          {busy || data?.checking ? "Checking…" : "Check all"}
        </button>
      </section>
      {error && <p className="journalEmpty">{error}</p>}

      <div className="connectorGrid">
        {list.map((c) => {
          const Icon = icons[c.id] ?? Plug;
          const status = c.last?.status;
          const waiting = !!watching[c.id];
          const history = c.history.slice(-48);
          return (
            <article key={c.id} className={`surface connectorCard ${status ?? "unknown"}`}>
              <header className="connectorHead">
                <span className="connectorIcon">
                  <Icon size={19} />
                </span>
                <div>
                  <h2>{c.name}</h2>
                  <p>{c.provider}</p>
                </div>
                <span className={`connectorPill ${status ?? "unknown"}`}>
                  <i />
                  {status ? label[status] : "Not checked"}
                </span>
              </header>

              <p className="connectorState">
                {!c.last ? (
                  "Waiting for the first check."
                ) : status === "ok" ? (
                  <>
                    Connected for <strong>{ago(c.since, now)}</strong>
                  </>
                ) : (
                  <>
                    {label[status!]} for <strong>{ago(c.since, now)}</strong>
                  </>
                )}
                {c.last && (
                  <span> · checked {ago(c.last.at, now) === "<1m" ? "just now" : `${ago(c.last.at, now)} ago`}</span>
                )}
              </p>
              {c.last && status !== "ok" && <p className="connectorDetail">{c.last.detail}</p>}
              {c.last && status === "ok" && c.last.detail && !/^connected$/i.test(c.last.detail) && (
                <p className="connectorDetail">{c.last.detail}</p>
              )}

              <div
                className="connectorHistory"
                aria-label={`Last ${history.length} checks, ${c.uptime ?? 0}% connected`}
              >
                <div className="connectorTicks">
                  {history.map((h, i) => (
                    <i key={i} className={h.status} title={`${new Date(h.at).toLocaleString()} · ${label[h.status]}`} />
                  ))}
                </div>
                <small>{history.length ? `${c.uptime}% up · last ${history.length} checks` : "No history yet"}</small>
              </div>

              <div className="connectorUsed">
                {c.usedBy.map((u) => (
                  <span key={u} className="tag soft">
                    {u}
                  </span>
                ))}
              </div>

              <footer className="connectorActions">
                {waiting ? (
                  <>
                    <span className="connectorWaiting">
                      <RefreshCw size={14} className="spin" /> Waiting for sign-in, checking every 10s…
                    </span>
                    <button
                      className="iconButton"
                      onClick={() => stopWatching(c.id)}
                      aria-label={`Stop waiting for ${c.name}`}
                    >
                      <X size={16} />
                    </button>
                  </>
                ) : status === "ok" ? (
                  <>
                    <button className="secondary" onClick={() => load(true)} disabled={busy}>
                      <RefreshCw size={15} className={busy ? "spin" : undefined} /> Check now
                    </button>
                    <button className="textButton" onClick={() => connect(c)}>
                      Reconnect
                    </button>
                  </>
                ) : (
                  <>
                    <button className="primary" onClick={() => connect(c)}>
                      {c.connect.kind === "url" ? <ExternalLink size={15} /> : <Clipboard size={15} />}
                      {c.connect.kind === "url" ? "Connect" : "Copy command & connect"}
                    </button>
                    <span className="connectorHint">
                      {c.connect.kind === "command" && <code>{c.connect.command}</code>} {c.connect.hint}
                    </span>
                  </>
                )}
              </footer>
            </article>
          );
        })}
      </div>
    </div>
  );
}
