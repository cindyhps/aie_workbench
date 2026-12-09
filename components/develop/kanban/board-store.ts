import { ApiError, api } from "@/lib/client/api";
import { STORAGE_KEYS, store } from "@/lib/client/browser";
import type { Board } from "@/lib/shared/kanban";

/* Where the board lives: the server's SQLite file, through /api/kanban (see lib/server/kanban.ts).
 * Boards saved by older versions in this browser's localStorage are moved over once, on first load. */

type Saved = { board: Board | null; updatedAt: string | null };

/**
 * Loads and saves the board. Saves run one at a time, in order; while one runs, only the newest board waits,
 * so quick moves never arrive out of order. Each save names the version it builds on, and when another tab
 * saved in between the server refuses it and `onReload` gets the latest board instead.
 */
export class BoardStore {
  private version: string | null = null;
  private running = false;
  private next: { board: Board; imported: boolean } | null = null;

  constructor(
    private readonly handlers: {
      /** "" after a successful save, otherwise the error message. */
      onResult: (error: string) => void;
      onReload: (board: Board | null) => void;
    },
  ) {}

  /** The saved board, or the one in this browser's localStorage when the server has none yet. */
  async load(): Promise<{ board: Board | null; imported: boolean }> {
    const saved = await api.get<Saved>("/api/kanban", undefined, "Could not load the board.");
    this.version = saved.updatedAt;
    if (saved.board) return { board: saved.board, imported: false };
    const legacy = store.json<Board | null>(STORAGE_KEYS.kanban, null);
    return { board: legacy, imported: !!legacy };
  }

  save(board: Board, imported = false) {
    this.next = { board, imported };
    if (!this.running) void this.flush();
  }

  private async flush() {
    this.running = true;
    while (this.next) {
      const { board, imported } = this.next;
      this.next = null;
      try {
        const res = await api.put<{ updatedAt: string }>(
          "/api/kanban",
          { board, imported, base: this.version },
          "Could not save the board.",
        );
        this.version = res.updatedAt;
        if (!this.next) this.handlers.onResult("");
      } catch (error) {
        if (error instanceof ApiError && error.status === 409) {
          this.next = null;
          const latest = await api.get<Saved>("/api/kanban").catch(() => null);
          if (latest) {
            this.version = latest.updatedAt;
            this.handlers.onReload(latest.board);
          }
        }
        this.handlers.onResult(error instanceof Error ? error.message : "Could not save the board.");
      }
    }
    this.running = false;
  }
}
