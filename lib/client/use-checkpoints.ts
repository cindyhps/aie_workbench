"use client";

import { useEffect, useMemo, useState } from "react";
import { api } from "./api";
import { STORAGE_KEYS, store } from "./browser";

/* Checkpoints: a short note per PR number ("what should my next session know?"), saved through
 * /api/checkpoints in Workbench's SQLite file (see lib/server/checkpoints.ts). Notes saved in this
 * browser's localStorage by older versions are moved over on first load. */

type Saved = { notes: Record<number, string>; noteAt: Record<number, string> };

export type Checkpoints = {
  /** The note for a PR, or "". */
  noteFor: (pr: number) => string;
  /** The most recently saved note, for "Continue from last time". */
  latest: { pr: number; note: string } | null;
  /** Saves a note; resolves false when the server could not save it. */
  save: (pr: number, note: string) => Promise<boolean>;
};

export function useCheckpoints(): Checkpoints {
  const [saved, setSaved] = useState<Saved>({ notes: {}, noteAt: {} });

  useEffect(() => {
    (async () => {
      let data = await api.get<Saved>("/api/checkpoints");
      const legacy = store.json<Partial<Saved>>(STORAGE_KEYS.checkpoints, {});
      if (Object.keys(data.notes).length === 0 && Object.values(legacy.notes ?? {}).some(Boolean)) {
        await api.put("/api/checkpoints", { ...legacy, imported: true });
        data = await api.get<Saved>("/api/checkpoints");
      }
      setSaved(data);
    })().catch(() => {});
  }, []);

  const latest = useMemo(() => {
    const { notes, noteAt } = saved;
    const pr = Object.keys(notes)
      .map(Number)
      .filter((n) => notes[n])
      .sort((a, b) => (noteAt[b] ?? "").localeCompare(noteAt[a] ?? ""))[0];
    return pr ? { pr, note: notes[pr] } : null;
  }, [saved]);

  return {
    noteFor: (pr) => saved.notes[pr] ?? "",
    latest,
    async save(pr, note) {
      setSaved((s) => ({
        notes: { ...s.notes, [pr]: note },
        noteAt: { ...s.noteAt, [pr]: new Date().toISOString() },
      }));
      return api
        .put("/api/checkpoints", { pr, note })
        .then(() => true)
        .catch(() => false);
    },
  };
}
