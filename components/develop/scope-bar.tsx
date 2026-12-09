"use client";

import { useRef } from "react";
import { projects } from "@/lib/config";
import type { Scope } from "@/lib/client/pr-workspace";
import { useCssHeight } from "../ui/use-css-height";
import { projectTone } from "./kanban/project-badge";

type Props = {
  scope: Scope;
  onPick: (scope: Scope) => void;
  /** Kanban card count per project id, plus `all`. */
  counts: Record<string, number>;
};

/** Sticky project picker under the masthead. It drives the board, the PR stack, and the history. */
export default function ScopeBar({ scope, onPick, counts }: Props) {
  const bar = useRef<HTMLDivElement>(null);
  useCssHeight(bar, "--scope-h");

  return (
    <div className="scopeBar" ref={bar}>
      <div className="kFilter" role="group" aria-label="Project for the board, pull requests, and history">
        <button aria-pressed={scope === "all"} onClick={() => onPick("all")}>
          All projects<span>{counts.all ?? 0}</span>
        </button>
        {projects.map((p) => (
          <button key={p.id} className={projectTone(p.id)} aria-pressed={scope === p.id} onClick={() => onPick(p.id)}>
            <i aria-hidden="true" />
            {p.name}
            <span>{counts[p.id] ?? 0}</span>
          </button>
        ))}
      </div>
      <span className="scopeHint">Board · Pull requests · History</span>
    </div>
  );
}
