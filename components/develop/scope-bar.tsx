"use client";

import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import { OTHER, projects } from "@/lib/config";
import type { Scope } from "@/lib/client/pr-workspace";
import { useCssHeight } from "../ui/use-css-height";
import AddProjectDialog from "./add-project";
import { projectTone } from "./kanban/project-badge";

type Props = {
  scope: Scope;
  onPick: (scope: Scope) => void;
  /** Kanban card count per project id, plus `all`. */
  counts: Record<string, number>;
  onToast: (message: string) => void;
};

/** Sticky project picker under the masthead. It drives the board, the PR stack, and the history; + adds a project. */
export default function ScopeBar({ scope, onPick, counts, onToast }: Props) {
  const bar = useRef<HTMLDivElement>(null);
  const [adding, setAdding] = useState(false);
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
        <button className={projectTone(OTHER.id)} aria-pressed={scope === OTHER.id} onClick={() => onPick(OTHER.id)}>
          <i aria-hidden="true" />
          {OTHER.name}
          <span>{counts[OTHER.id] ?? 0}</span>
        </button>
        <button className="scopeAdd" onClick={() => setAdding(true)} aria-label="Add project" title="Add project">
          <Plus size={15} />
        </button>
      </div>
      <span className="scopeHint">Board · Pull requests · History</span>
      {adding && <AddProjectDialog onClose={() => setAdding(false)} onToast={onToast} />}
    </div>
  );
}
