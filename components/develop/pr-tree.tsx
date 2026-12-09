"use client";

import { useMemo } from "react";
import { GitBranch } from "lucide-react";
import { cleanTitle, type PrStack } from "@/lib/shared/pr-stack";

/* The PR tree: one row per PR with git-graph style rails on the left. It highlights the merge path of the
 * selected PR. */

type Props = { stack: PrStack; selected: number | null; onSelect: (n: number) => void };

type Row = {
  key: string;
  depth: number;
  chain: string[];
  later: boolean[];
  hasChildren: boolean;
  pr?: number;
  trunk?: string;
};

function treeRows(stack: PrStack) {
  const rows: Row[] = [];
  const walk = (n: number, depth: number, chain: string[], later: boolean[]) => {
    const pr = stack.prs.get(n)!;
    const key = `p:${n}`;
    rows.push({ key, depth, chain: [...chain, key], later, hasChildren: pr.children.length > 0, pr: n });
    pr.children.forEach((c, i) => walk(c, depth + 1, [...chain, key], [...later, i < pr.children.length - 1]));
  };
  stack.trunks.forEach((t) => {
    const key = `t:${t.name}`;
    rows.push({ key, depth: 0, chain: [key], later: [false], hasChildren: true, trunk: t.name });
    t.children.forEach((c, i) => walk(c, 1, [key], [false, i < t.children.length - 1]));
  });
  return rows;
}

/* Lane width comes from CSS (--lane), so the tree can tighten on small screens. */
const lane = (n: number) => `calc(var(--lane) * ${n})`;
export default function PrTree({ stack, selected, onSelect }: Props) {
  const rows = useMemo(() => treeRows(stack), [stack]);
  const rowIndex = useMemo(() => new Map(rows.map((r, i) => [r.key, i])), [rows]);
  const pathKeys = useMemo(() => {
    if (!selected || !stack.prs.has(selected)) return [] as string[];
    const nums = stack.ancestry(selected);
    return [`t:${stack.prs.get(nums[0])!.base}`, ...nums.map((n) => `p:${n}`)];
  }, [stack, selected]);
  const onPath = new Set(pathKeys);
  const maxDepth = Math.max(...rows.map((r) => r.depth), 0);
  const gutter = `calc(var(--lane) * ${maxDepth + 1} + 6px)`;
  if (!rows.length) return <p className="graphEmpty">No open pull requests in this view.</p>;

  return (
    <ol
      className="prTree"
      style={{ ["--gutter" as string]: gutter }}
      aria-label="Pull request stack, base branches first"
    >
      {rows.map((row, r) => {
        const d = row.depth;
        const x = (l: number) => lane(l + 0.5);
        /* path segment owned by ancestor at lane l is purple down to the on-path child's row */
        const pathRow = (l: number) =>
          pathKeys[l] === row.chain[l] && pathKeys[l + 1] ? (rowIndex.get(pathKeys[l + 1]) ?? -1) : -1;
        const rails = [];
        for (let l = 0; l < d; l++) {
          const target = pathRow(l);
          if (l < d - 1) {
            if (row.later[l + 1])
              rails.push(<i key={`v${l}`} className={`rail full${target > r ? " on" : ""}`} style={{ left: x(l) }} />);
          } else {
            rails.push(<i key="top" className={`rail top${target >= r ? " on" : ""}`} style={{ left: x(l) }} />);
            if (row.later[d])
              rails.push(<i key="bot" className={`rail bottom${target > r ? " on" : ""}`} style={{ left: x(l) }} />);
            rails.push(
              <i
                key="h"
                className={`rail elbow${onPath.has(row.key) ? " on" : ""}`}
                style={{ left: x(l), width: lane(1) }}
              />,
            );
          }
        }
        if (row.hasChildren)
          rails.push(
            <i
              key="stub"
              className={`rail bottom${onPath.has(row.key) && pathKeys[d + 1] ? " on" : ""}`}
              style={{ left: x(d) }}
            />,
          );

        if (row.trunk)
          return (
            <li key={row.key} className="treeRow trunkRow">
              <span className="treeGutter" aria-hidden="true">
                {rails}
                <b className="treeDot trunk" style={{ left: x(d) }} />
              </span>
              <span className="treeTrunk">
                <GitBranch size={15} />
                <code>{row.trunk}</code>
                <small>base branch</small>
              </span>
            </li>
          );

        const pr = stack.prs.get(row.pr!)!;
        const st = stack.state(pr);
        return (
          <li key={row.key} className={`treeRow tone-${st.tone}${onPath.has(row.key) ? " onPath" : ""}`}>
            <span className="treeGutter" aria-hidden="true">
              {rails}
              <b className="treeDot" style={{ left: x(d) }} />
            </span>
            <button
              className={`treeCard${pr.mine ? "" : " others"}`}
              aria-pressed={selected === pr.number}
              onClick={() => onSelect(pr.number)}
              aria-label={`PR #${pr.number}: ${pr.title}. ${st.label}. Base ${pr.base}.`}
            >
              <span className="treeMain">
                <span className="treeTitle">
                  <span className="graphNumber">#{pr.number}</span>
                  <strong title={pr.title}>{cleanTitle(pr.title)}</strong>
                </span>
                <span className="treeMeta">
                  <span title={pr.head}>{pr.head}</span>
                  {!pr.mine && <em>@{pr.author}</em>}
                  <span className="treeDiff">
                    +{pr.additions} −{pr.deletions}
                  </span>
                </span>
              </span>
              <span className="treeState">
                <i />
                {st.label}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
