import { homedir } from "node:os";
import { join } from "node:path";

/* Server-only settings, read once from the environment. Every value has a working default, so
 * .env.local is optional; see .env.example for what each one does. */

const int = (name: string, fallback: number) => {
  const value = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
};

export const env = Object.freeze({
  /** Workbench's own data: journal/, calendar/, workbench.sqlite. */
  dataDir: process.env.WORKBENCH_DATA_DIR || join(homedir(), ".local", "share", "aie-workbench"),
  /** Claude Code's folder, read for skills/ and session logs in projects/. Same variable Claude Code uses. */
  claudeDir: process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"),
  /** systemd user unit that "Sync now" starts (it refreshes the calendar and journal files). */
  syncService: process.env.WORKBENCH_SYNC_SERVICE || "daily-update-sync.service",
  /** daily-update sync script the Updates page runs with a mode (pull: Sync, today: Draft today). */
  syncScript:
    process.env.WORKBENCH_SYNC_SCRIPT ||
    join(
      process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"),
      "skills",
      "daily-update",
      "scripts",
      "scheduled-sync.sh",
    ),
  /** Where "Explain flow" saves PR diagrams. Must sit inside the Excalidraw MCP server's EXCALIDRAW_EXPORT_DIR. */
  flowDir: process.env.WORKBENCH_FLOW_DIR || join(homedir(), "Documents", "diagrams", "pr-flows"),
  /** The Excalidraw canvas the MCP server draws on (its EXPRESS_SERVER_URL). */
  excalidrawUrl: process.env.WORKBENCH_EXCALIDRAW_URL || "http://127.0.0.1:3031",
  /** Session log folders whose name contains this text are skipped (unattended automation runs). */
  sessionExclude: process.env.WORKBENCH_SESSION_EXCLUDE ?? "cache-daily-update",
  /** How far back Project history looks. */
  historyDays: int("WORKBENCH_HISTORY_DAYS", 60),
  /** How long open-PR lists are cached before GitHub is asked again. */
  prCacheSeconds: int("WORKBENCH_PR_CACHE_SECONDS", 60),
  /** Connectors are re-checked in the background when the last check is older than this. */
  connectorCheckMinutes: int("WORKBENCH_CONNECTOR_CHECK_MINUTES", 15),
});
