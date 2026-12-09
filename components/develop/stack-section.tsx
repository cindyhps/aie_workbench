"use client";

import { useMemo, useState } from "react";
import { GitBranch, RefreshCw } from "lucide-react";
import { ago } from "@/lib/shared/format";
import type { PrWorkspace, ProjectPrs } from "@/lib/client/pr-workspace";
import { Segmented } from "../ui/segmented";
import PrMap from "./pr-map";
import PrTree from "./pr-tree";
import type { StackSelection } from "./use-stack-selection";

const STACK_VIEWS = ["Tree", "Map"] as const;

type Props = {
  workspace: PrWorkspace;
  selection: StackSelection;
  loading: boolean;
  onReload: () => void;
};

const repoName = (g: ProjectPrs) => g.project.repo.split("/")[1];

/** Open PRs of the projects in scope, as an indented tree or a branch map, with the selected PR's merge order. */
export default function StackSection({ workspace, selection, loading, onReload }: Props) {
  const [stackView, setStackView] = useState<(typeof STACK_VIEWS)[number]>("Tree");
  const { scope, group, pr, selected, select, setPr } = selection;
  const { live, error } = workspace;

  const shown = useMemo(() => workspace.inScope(scope), [workspace, scope]);
  /* Memoised so the map does not lay itself out (and re-scroll) on every render. */
  const mapGroups = useMemo(
    () =>
      shown
        .filter((g) => g.stack?.size)
        .map((g) => ({ id: g.project.id, name: g.project.name, repo: g.project.repo, stack: g.stack! })),
    [shown],
  );
  const mapSelected = useMemo(() => ({ group: group.project.id, pr }), [group, pr]);

  const one = shown.length === 1 ? shown[0] : null;
  const path = selected && group.stack ? group.stack.ancestry(selected.number) : [];

  return (
    <section className="surface stack">
      <div className="sectionHead">
        <div>
          <h2>Pull request stack</h2>
          <p>
            <GitBranch size={14} /> {one ? repoName(one) : `${shown.length} projects`} <span className="slash">/</span>{" "}
            {summary(workspace, shown, one)}
          </p>
        </div>
        <div className="stackControls">
          <Segmented label="Stack view" compact options={STACK_VIEWS} value={stackView} onChange={setStackView} />
          <button
            className="iconButton"
            onClick={onReload}
            disabled={loading}
            aria-label="Refresh from GitHub"
            title="Refresh from GitHub"
          >
            <RefreshCw size={16} className={loading ? "spin" : undefined} />
          </button>
        </div>
      </div>

      {error && (
        <p className="stackNotice">
          {error}. Check <code>gh auth status</code> on the Connectors page.
        </p>
      )}
      {!live && !error && <p className="graphEmpty">Loading pull requests…</p>}

      {live && stackView === "Map" && (
        <>
          {/* One canvas for every visible project; a project that failed or has nothing open is noted above it. */}
          {shown
            .filter((g) => !g.stack?.size)
            .map((g) => (
              <p key={g.project.id} className={g.error ? "stackNotice" : "graphEmpty mapNote"}>
                {g.error
                  ? `${g.project.name}: ${g.error}`
                  : g.stack
                    ? `No open pull requests in ${g.project.short}.`
                    : `Loading ${g.project.short}…`}
              </p>
            ))}
          <PrMap groups={mapGroups} selected={mapSelected} onSelect={select} />
        </>
      )}

      {/* Tree: with several projects the list scrolls in its own box, and each project's small heading stays pinned. */}
      {live && stackView === "Tree" && (
        <div className={one ? undefined : "stackScroll"}>
          {shown.map((g) => (
            <div key={g.project.id} className="stackGroup">
              {!one && (
                <div className="stackGroupHead">
                  <strong>{g.project.name}</strong>
                  <span>
                    {repoName(g)} · {g.stack ? `${g.stack.size} open` : g.error ? "unavailable" : "loading…"}
                  </span>
                </div>
              )}
              <TreeBody group={g} selected={g.project.id === group.project.id ? pr : null} onSelect={select} />
            </div>
          ))}
        </div>
      )}

      {path.length > 0 && shown.includes(group) && (
        <div className="mergePath" aria-label="Merge order for the selected pull request">
          <span>Merge order{!one ? ` · ${group.project.short}` : ""}</span>
          <ol>
            <li>
              <code>{group.stack!.get(path[0])!.base}</code>
            </li>
            {path.map((n) => (
              <li key={n}>
                <button onClick={() => setPr(n)} aria-current={n === pr ? "true" : undefined}>
                  #{n}
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}

function TreeBody({
  group: g,
  selected,
  onSelect,
}: {
  group: ProjectPrs;
  selected: number | null;
  onSelect: (project: string, n: number) => void;
}) {
  if (g.error && !g.stack) return <p className="stackNotice">{g.error}</p>;
  if (!g.stack) return null;
  if (!g.stack.size) return <p className="graphEmpty">No open pull requests in {g.project.short}.</p>;
  return <PrTree stack={g.stack} selected={selected} onSelect={(n) => onSelect(g.project.id, n)} />;
}

/** "12 open · 2 base branches · synced 3m ago", or the loading/error state. */
function summary(workspace: PrWorkspace, shown: readonly ProjectPrs[], one: ProjectPrs | null) {
  if (!workspace.live) return workspace.error ? "GitHub unavailable" : "Loading from GitHub…";
  const open = shown.reduce((n, g) => n + (g.stack?.size ?? 0), 0);
  const fetched = shown
    .map((g) => g.data?.fetchedAt)
    .filter(Boolean)
    .sort()[0];
  const trunks = one?.stack?.trunks.length;
  return [
    `${open} open`,
    trunks !== undefined && `${trunks} base ${trunks === 1 ? "branch" : "branches"}`,
    fetched && `synced ${ago(fetched)}`,
  ]
    .filter(Boolean)
    .join(" · ");
}
