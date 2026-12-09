import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { env } from "../env";

/**
 * The one SQLite connection Workbench uses (Node's built-in node:sqlite, no native module to install).
 * Services register their tables through `schema()`; each statement runs once per process.
 */
export class WorkbenchDatabase {
  private static connection: DatabaseSync | undefined;
  private static applied = new Set<string>();

  static get(): DatabaseSync {
    if (!this.connection) {
      mkdirSync(env.dataDir, { recursive: true, mode: 0o700 });
      this.connection = new DatabaseSync(join(env.dataDir, "workbench.sqlite"));
      this.connection.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 3000;");
    }
    return this.connection;
  }

  /** The connection, after making sure `ddl` (CREATE TABLE IF NOT EXISTS …) has run. */
  static schema(ddl: string): DatabaseSync {
    const db = this.get();
    if (!this.applied.has(ddl)) {
      db.exec(ddl);
      this.applied.add(ddl);
    }
    return db;
  }
}
