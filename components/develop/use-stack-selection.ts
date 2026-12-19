"use client";

import { useEffect, useState } from "react";
import { config } from "@/lib/config";
import { STORAGE_KEYS, store } from "@/lib/client/browser";
import type { PrWorkspace, Scope } from "@/lib/client/pr-workspace";

/* What the Develop page is looking at: the project scope (shared by the board, PR stack, and history) and
 * the selected pull request. The scope is saved in this browser; `?project=<id>` in the URL overrides it. */

export type StackSelection = ReturnType<typeof useStackSelection>;

export function useStackSelection(workspace: PrWorkspace) {
  const [scope, setScope] = useState<Scope>("all");
  const [projectId, setProjectId] = useState(config.defaultProject.id);
  const [pr, setPr] = useState<number | null>(null);

  function pickScope(next: Scope) {
    setScope(next);
    store.setText(STORAGE_KEYS.prScope, next);
    if (config.hasProject(next)) setProjectId(next);
  }

  /** Select a PR inside a project's stack. */
  function select(project: string, n: number) {
    setProjectId(project);
    setPr(n);
  }

  /** Select a PR opened from elsewhere (Recent page, a Kanban card), widening the scope when it hides it. */
  function focus(n: number, project?: string) {
    if (project) {
      setProjectId(project);
      if (scope !== "all" && scope !== project) pickScope(project);
    }
    setPr(n);
  }

  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("project");
    const saved = config.hasProjectOrOther(fromUrl) ? fromUrl : store.text(STORAGE_KEYS.prScope);
    if (saved && (saved === "all" || config.hasProjectOrOther(saved))) pickScope(saved);
  }, []);

  /* Keep a valid selection: a PR inside one of the visible projects, preferring my own. Wait until every
   * visible project has loaded, so the first repository to answer does not win the selection. */
  useEffect(() => {
    const shown = workspace.inScope(scope);
    if (shown.some((g) => !g.stack && !g.error)) return;
    const visible = shown.filter((g) => g.stack?.size);
    if (!visible.length) return;
    const current = visible.find((g) => g.project.id === projectId);
    if (pr !== null && current?.stack!.has(pr)) return;
    const group = current ?? visible[0];
    const prs = group.stack!.order().map((n) => group.stack!.get(n)!);
    select(group.project.id, (prs.find((item) => item.mine) ?? prs[0]).number);
  }, [workspace, scope]);

  const group = workspace.group(projectId);
  const selected = (pr !== null && group.stack?.get(pr)) || null;

  return { scope, pickScope, projectId, pr, setPr, select, focus, group, selected };
}
