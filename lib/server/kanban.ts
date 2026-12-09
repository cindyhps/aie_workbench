import { COLUMN_TITLES, type Board, type Task } from "../shared/kanban";
import { WorkbenchDatabase } from "./core/database";
import { HttpError } from "./core/http";
import { TextHistory } from "./core/text-history";

/* The Kanban board, saved in Workbench's SQLite file (see core/database.ts) instead of the browser, so it
 * survives clearing site data and is the same on localhost and 127.0.0.1.
 *
 * - kanban_board: one row holding the whole board as JSON (the board is small and always saved whole).
 * - kanban_history: one short text line per change ("Moved "X": Backlog → Done"), kept for a year
 *   (see core/text-history.ts). About 100 bytes a line, so a busy year stays around a few MB. */

/** Largest board accepted, as JSON. A board of a few hundred cards is far below this. */
const MAX_BOARD_BYTES = 1_000_000;

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS kanban_board (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    data TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`;

type SaveOptions = { base?: string | null; imported?: boolean };
type Change = { subject: string; line: string };
type Placed = { task: Task; col: string };

const columnName = (col: string) => COLUMN_TITLES[col] ?? col;
const quote = (title: string) => `"${title.trim()}"`;

export class KanbanStore {
  private readonly log = new TextHistory("kanban_history", "project");

  private get db() {
    return WorkbenchDatabase.schema(SCHEMA);
  }

  /** The saved board, or null before the first save. */
  load(): { board: Board | null; updatedAt: string | null } {
    const row = this.db.prepare("SELECT data, updated_at FROM kanban_board WHERE id = 1").get() as
      { data: string; updated_at: string } | undefined;
    return row ? { board: JSON.parse(row.data) as Board, updatedAt: row.updated_at } : { board: null, updatedAt: null };
  }

  /**
   * Saves the whole board and logs what changed since the saved one.
   * `base` is the `updatedAt` the caller last loaded or saved (null for the first save). A different value
   * means another tab saved in between, so the save is refused (409) instead of overwriting that work.
   * `imported` is the first save, moved over from the browser's localStorage: it logs one summary line.
   */
  save(input: unknown, { base = null, imported = false }: SaveOptions = {}): { updatedAt: string; logged: number } {
    const board = KanbanStore.validate(input);
    const data = JSON.stringify(board);
    if (data.length > MAX_BOARD_BYTES) throw new HttpError(413, "The board is too large to save.");

    const { board: previous, updatedAt } = this.load();
    if (updatedAt !== base) throw new HttpError(409, "The board was changed in another tab. Reloaded the latest.");
    const changes = imported || !previous ? KanbanStore.importSummary(board) : KanbanStore.diff(previous, board);
    if (previous && changes.length === 0 && data === JSON.stringify(previous))
      return { updatedAt: updatedAt!, logged: 0 };
    const now = new Date().toISOString();
    const db = this.db;
    db.exec("BEGIN");
    try {
      db.prepare(
        "INSERT INTO kanban_board (id, data, updated_at) VALUES (1, ?, ?) " +
          "ON CONFLICT (id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at",
      ).run(data, now);
      this.log.add(changes, now);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    return { updatedAt: now, logged: changes.length };
  }

  /** Newest history lines first, optionally for one project. */
  history({ project, limit }: { project?: string | null; limit?: number } = {}) {
    return this.log.list({ subject: project, limit });
  }

  /** Checks the request body has the board's shape; anything else is a 400. */
  private static validate(input: unknown): Board {
    const b = input as Board | null;
    const ok =
      !!b &&
      Array.isArray(b.order) &&
      b.order.every((c) => typeof c === "string") &&
      typeof b.cols === "object" &&
      b.order.every((c) => Array.isArray(b.cols[c])) &&
      Object.values(b.cols).every((list) =>
        list.every((t) => t && typeof t.id === "string" && typeof t.title === "string"),
      );
    if (!ok) throw new HttpError(400, "That is not a Kanban board.");
    return b;
  }

  private static place(board: Board): Map<string, Placed> {
    const out = new Map<string, Placed>();
    for (const [col, tasks] of Object.entries(board.cols)) for (const task of tasks) out.set(task.id, { task, col });
    return out;
  }

  private static importSummary(board: Board): Change[] {
    const count = Object.values(board.cols).reduce((n, list) => n + list.length, 0);
    return [{ subject: "all", line: `Board saved to the database (${count} cards)` }];
  }

  /** One line per card that was added, deleted, moved to another column, renamed, or re-prioritised.
   *  Reordering inside a column and links matched from the journal are not logged. */
  private static diff(before: Board, after: Board): Change[] {
    const old = KanbanStore.place(before);
    const now = KanbanStore.place(after);
    const changes: Change[] = [];
    for (const [id, { task, col }] of now) {
      const was = old.get(id);
      const add = (line: string) => changes.push({ subject: task.project, line });
      if (!was) {
        add(
          task.auto === "pr" && task.pr
            ? `PR #${task.pr.number} ${quote(task.title)} added to ${columnName(col)}`
            : `Added ${quote(task.title)} to ${columnName(col)}`,
        );
        continue;
      }
      if (was.task.title.trim() !== task.title.trim()) add(`Renamed ${quote(was.task.title)} to ${quote(task.title)}`);
      if (was.col !== col) add(`Moved ${quote(task.title)}: ${columnName(was.col)} → ${columnName(col)}`);
      if (was.task.priority !== task.priority)
        add(`${quote(task.title)} priority ${was.task.priority} → ${task.priority}`);
      if ((was.task.due ?? "") !== (task.due ?? ""))
        add(task.due ? `${quote(task.title)} due ${task.due}` : `${quote(task.title)} due date removed`);
      if (was.task.project !== task.project) add(`${quote(task.title)} moved from project ${was.task.project}`);
    }
    for (const [id, { task, col }] of old)
      if (!now.has(id))
        changes.push({ subject: task.project, line: `Deleted ${quote(task.title)} from ${columnName(col)}` });
    return changes;
  }
}

export const kanbanStore = new KanbanStore();
