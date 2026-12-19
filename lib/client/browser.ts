/* Browser-only helpers: saved preferences and the clipboard. Only view choices (theme, scope, modes) live in
 * localStorage now. The Kanban board, focus list, and checkpoints are saved on the server (SQLite); their old
 * keys are still read once to move data saved by older versions over. */

/** Every localStorage key Workbench uses, in one place. Changing one loses what users saved under it. */
export const STORAGE_KEYS = {
  prScope: "aie-pr-scope",
  /** Legacy: moved to SQLite (/api/checkpoints). Read once for the move. */
  checkpoints: "aie-workbench-preview",
  /** Legacy: moved to SQLite (/api/kanban). Read once for the move. */
  kanban: "aie-kanban",
  kanbanDoneHidden: "aie-kanban-done-hidden",
  journalMode: "aie-journal-mode",
  /** Legacy: moved to SQLite (/api/focus). Read once for the move. */
  todayFocus: "aie-today-focus",
  calendarAutoSync: "aie-calendar-autosync",
  continueOpen: "aie-continue-open",
  theme: "aie-theme",
} as const;

/** Inline script run in <head> before paint (see app/layout.tsx) that applies the saved theme, or the
 * system one, so the page never flashes the wrong theme. Kept here, not in the "use client" switch,
 * because the server layout must import it as a plain string. */
export const THEME_BOOT =
  `try{var t=localStorage.getItem(${JSON.stringify(STORAGE_KEYS.theme)});` +
  `if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";` +
  `document.documentElement.dataset.theme=t}catch(e){}`;

/** localStorage access that never throws (private mode, quota, blocked storage, bad JSON). */
export const store = {
  text(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setText(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* storage unavailable: keep working unsaved */
    }
  },
  json<T>(key: string, fallback: T): T {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback;
    } catch {
      return fallback;
    }
  },
  setJson(key: string, value: unknown) {
    store.setText(key, JSON.stringify(value));
  },
};

/** Copies text and reports the outcome through `notify` (the app's toast). */
export async function copyText(text: string, notify: (message: string) => void, done = "Copied to clipboard") {
  try {
    await navigator.clipboard.writeText(text);
    notify(done);
  } catch {
    notify("Clipboard unavailable. Select the text to copy it.");
  }
}

/** Copies HTML with a plain-text fallback, so rich editors (Google Docs) paste it formatted. */
export async function copyRich(
  html: string,
  plain: string,
  notify: (message: string) => void,
  done = "Copied to clipboard",
) {
  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        "text/html": new Blob([html], { type: "text/html" }),
        "text/plain": new Blob([plain], { type: "text/plain" }),
      }),
    ]);
    notify(done);
  } catch {
    await copyText(plain, notify, done);
  }
}
