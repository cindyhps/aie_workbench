import type { ConnectorCheck, ConnectorDef, ConnectorState, ConnectorStatus } from "../shared/types";
import { WorkbenchDatabase } from "./core/database";
import { Command, NOT_FOUND } from "./core/command";
import { env } from "./env";

/* Connectors Workbench and its skills depend on. Each is an account link owned by another tool, so
 * Workbench never holds tokens: claude.ai connectors are linked on claude.ai and used by every Claude
 * Code session; GitHub is the `gh` CLI login. Add or remove entries here to fit your setup. */
const CLAUDE_CONNECTORS = "https://claude.ai/settings/connectors";
const claudeConnector = (id: string, name: string, usedBy: string[]): ConnectorDef => ({
  id,
  name,
  provider: "claude.ai connector",
  usedBy,
  probe: { kind: "mcp", server: `claude.ai ${name}` },
  connect: { kind: "url", url: CLAUDE_CONNECTORS, hint: `Connect ${name} on claude.ai with your account.` },
});

export const CONNECTORS: ConnectorDef[] = [
  claudeConnector("google-calendar", "Google Calendar", ["Agenda", "daily-update sync", "weekly-report"]),
  claudeConnector("gmail", "Gmail", ["weekly-report email"]),
  claudeConnector("google-drive", "Google Drive", ["journal import from Google Docs"]),
  {
    id: "github",
    name: "GitHub",
    provider: "gh CLI",
    usedBy: ["Pull requests", "weekly-report", "daily-update"],
    probe: { kind: "gh" },
    connect: {
      kind: "command",
      command: "gh auth login --web",
      hint: "Run this in a terminal and finish the sign-in in the browser.",
    },
  },
];

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS connector_checks (
    id INTEGER PRIMARY KEY,
    connector TEXT NOT NULL,
    status TEXT NOT NULL,
    detail TEXT NOT NULL,
    checked_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS connector_checks_by ON connector_checks(connector, id);`;

/**
 * Checks whether each connector works by asking the tool that owns it (`claude mcp list`, `gh auth status`),
 * and keeps every result in SQLite so the page can show uptime and how long the current state has lasted.
 * Only one check runs at a time; a second call joins the running one.
 */
export class ConnectorMonitor {
  /** Checks kept in total; older rows are pruned after each check. */
  private static readonly KEEP_CHECKS = 5000;
  readonly autoCheckMs = env.connectorCheckMinutes * 60_000;
  private inFlight: Promise<void> | null = null;

  constructor(private readonly defs: ConnectorDef[] = CONNECTORS) {}

  private get db() {
    return WorkbenchDatabase.schema(SCHEMA);
  }

  get checking() {
    return this.inFlight !== null;
  }

  checkAll(): Promise<void> {
    this.inFlight ??= this.runChecks().finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }

  /** Starts a background check when the last one is older than the auto-check interval. */
  checkIfStale() {
    if (!this.checking && Date.now() - this.lastCheckAt() > this.autoCheckMs) this.checkAll().catch(() => {});
  }

  states(): ConnectorState[] {
    const select = this.db.prepare(
      "SELECT status, detail, checked_at AS at FROM connector_checks WHERE connector = ? ORDER BY id DESC LIMIT 96",
    );
    return this.defs.map((def) => {
      const history = (select.all(def.id) as ConnectorCheck[]).reverse();
      const last = history.at(-1) ?? null;
      let since: string | null = null;
      for (let i = history.length - 1; i >= 0 && history[i].status === last?.status; i--) since = history[i].at;
      const uptime = history.length
        ? Math.round((history.filter((c) => c.status === "ok").length / history.length) * 100)
        : null;
      return { ...def, last, since, uptime, history };
    });
  }

  payload() {
    return { connectors: this.states(), checking: this.checking, autoCheckMinutes: this.autoCheckMs / 60_000 };
  }

  private lastCheckAt() {
    const row = this.db.prepare("SELECT MAX(checked_at) AS at FROM connector_checks").get() as
      { at: string | null } | undefined;
    return row?.at ? Date.parse(row.at) : 0;
  }

  private async runChecks() {
    const [mcp, gh] = await Promise.all([ConnectorMonitor.mcpStatuses(), ConnectorMonitor.ghStatus()]);
    const insert = this.db.prepare(
      "INSERT INTO connector_checks (connector,status,detail,checked_at) VALUES (?, ?, ?, ?)",
    );
    for (const def of this.defs) {
      const check =
        def.probe.kind === "gh"
          ? gh
          : (mcp.failure ??
            mcp.map.get(def.probe.server) ?? {
              status: "missing" as const,
              detail: `${def.probe.server} is not configured in Claude Code.`,
              at: new Date().toISOString(),
            });
      insert.run(def.id, check.status, check.detail.slice(0, 300), check.at);
    }
    this.db.exec(
      `DELETE FROM connector_checks WHERE id NOT IN (SELECT id FROM connector_checks ORDER BY id DESC LIMIT ${ConnectorMonitor.KEEP_CHECKS})`,
    );
  }

  /** `claude mcp list` prints one line per server: "<name>: <url> - ✔ Connected" (or "! Needs authentication", "✘ Failed to connect"). */
  private static async mcpStatuses() {
    const { code, out } = await new Command("claude", 90_000, 1024 * 1024).run(["mcp", "list"]);
    const map = new Map<string, ConnectorCheck>();
    const at = new Date().toISOString();
    if (code === NOT_FOUND)
      return { map, failure: { status: "missing", detail: "claude CLI not found on PATH.", at } as ConnectorCheck };
    for (const line of out.split("\n")) {
      const m = /^(.+?): .* - (.+)$/.exec(line.trim());
      if (!m) continue;
      const text = m[2].trim();
      const status: ConnectorStatus =
        /connected/i.test(text) && !/fail/i.test(text) ? "ok" : /auth/i.test(text) ? "auth" : "error";
      map.set(m[1].trim(), { status, detail: text.replace(/^[^\p{L}]+/u, ""), at });
    }
    return {
      map,
      failure: map.size
        ? null
        : ({ status: "error", detail: "claude mcp list returned no servers.", at } as ConnectorCheck),
    };
  }

  private static async ghStatus(): Promise<ConnectorCheck> {
    const { code, out } = await new Command("gh", 20_000, 1024 * 1024).run([
      "auth",
      "status",
      "--hostname",
      "github.com",
    ]);
    const at = new Date().toISOString();
    if (code === NOT_FOUND) return { status: "missing", detail: "gh CLI not found on PATH.", at };
    const account = /account (\S+)/.exec(out)?.[1];
    return code === 0
      ? { status: "ok", detail: account ? `Signed in as ${account}` : "Signed in", at }
      : { status: "auth", detail: "Not signed in to github.com", at };
  }
}

export const connectorMonitor = new ConnectorMonitor();
