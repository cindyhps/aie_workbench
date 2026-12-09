import type { PullRequest } from "./types";

/* Pull request stacks. A PR's parent is the open PR whose head branch is its base, so stacked PRs form
 * a tree under each base branch ("trunk"). Pure logic, shared by the PR tree, the map, and the Kanban sync. */

export type StackPr = PullRequest & {
  parent: number | null;
  trunk: string;
  depth: number;
  children: number[];
  mine: boolean;
};
export type Trunk = { name: string; children: number[] };
export type Tone = "green" | "amber" | "red" | "grey" | "blue";
export type PrState = { label: string; tone: Tone; next: string };

export class PrStack {
  private constructor(
    readonly prs: Map<number, StackPr>,
    readonly trunks: Trunk[],
  ) {}

  /**
   * Builds the stacks for one project. `match` (regex source) keeps the project's PRs plus every parent
   * and child of a matching PR, so a stack is never cut in half; without it every open PR is kept.
   */
  static build(all: PullRequest[], login: string, match?: string): PrStack {
    const pattern = match ? new RegExp(match, "i") : null;
    const byHead = new Map<string, PullRequest>();
    for (const pr of [...all].sort((a, b) => a.number - b.number)) if (!byHead.has(pr.head)) byHead.set(pr.head, pr);
    const childrenOf = new Map<string, PullRequest[]>();
    for (const pr of all) childrenOf.set(pr.base, [...(childrenOf.get(pr.base) ?? []), pr]);

    const keep = new Set<number>();
    const seeds = pattern ? all.filter((pr) => pattern.test(`${pr.title} ${pr.head} ${pr.base}`)) : all;
    for (const seed of seeds) {
      /* Walk down to the trunk (with a guard against branch cycles)… */
      const guard = new Set<number>();
      for (let cur: PullRequest | undefined = seed; cur && !guard.has(cur.number); cur = byHead.get(cur.base)) {
        guard.add(cur.number);
        keep.add(cur.number);
      }
    }
    /* …and up through every PR stacked on top. */
    const queue = seeds.map((pr) => pr.head);
    while (queue.length)
      for (const child of childrenOf.get(queue.shift()!) ?? [])
        if (!keep.has(child.number)) {
          keep.add(child.number);
          queue.push(child.head);
        }

    const prs = new Map<number, StackPr>();
    for (const pr of all)
      if (keep.has(pr.number))
        prs.set(pr.number, { ...pr, parent: null, trunk: pr.base, depth: 1, children: [], mine: pr.author === login });
    const trunkMap = new Map<string, number[]>();
    for (const pr of [...prs.values()].sort((a, b) => a.number - b.number)) {
      const parent = byHead.get(pr.base);
      if (parent && prs.has(parent.number) && parent.number !== pr.number) {
        pr.parent = parent.number;
        prs.get(parent.number)!.children.push(pr.number);
      } else trunkMap.set(pr.base, [...(trunkMap.get(pr.base) ?? []), pr.number]);
    }

    const stack = new PrStack(prs, []);
    const trunks = [...trunkMap.entries()]
      .map(([name, children]) => ({ name, children }))
      .sort((a, b) => stack.treeSize(b.children) - stack.treeSize(a.children) || a.name.localeCompare(b.name));
    const visit = (n: number, depth: number, trunk: string, seen: Set<number>) => {
      if (seen.has(n)) return;
      seen.add(n);
      const pr = prs.get(n)!;
      pr.depth = depth;
      pr.trunk = trunk;
      pr.children.forEach((c) => visit(c, depth + 1, trunk, seen));
    };
    trunks.forEach((t) => t.children.forEach((c) => visit(c, 1, t.name, new Set())));
    return new PrStack(prs, trunks);
  }

  get size() {
    return this.prs.size;
  }
  get(n: number) {
    return this.prs.get(n);
  }
  has(n: number) {
    return this.prs.has(n);
  }

  /** PR numbers in tree order: each trunk's PRs depth-first, parents before children. */
  order(): number[] {
    const out: number[] = [];
    const walk = (n: number) => {
      out.push(n);
      this.prs.get(n)?.children.forEach(walk);
    };
    this.trunks.forEach((t) => t.children.forEach(walk));
    return out;
  }

  /** The PR and every parent below it, from the one nearest the trunk up to `n`: the merge order. */
  ancestry(n: number): number[] {
    const path: number[] = [];
    for (
      let cur = this.prs.get(n);
      cur && !path.includes(cur.number);
      cur = cur.parent ? this.prs.get(cur.parent) : undefined
    )
      path.unshift(cur.number);
    return path;
  }

  /** Review state of a PR in its stack, with the next step for whoever is looking (author or reviewer). */
  state(pr: StackPr): PrState {
    const parent = pr.parent ? `#${pr.parent}` : "";
    const who = `@${pr.author}`;
    if (pr.isDraft)
      return {
        label: "Draft",
        tone: "grey",
        next: pr.mine
          ? "Finish the draft and mark it ready for review."
          : `Still a draft by ${who}. Nothing to review yet.`,
      };
    if (pr.review === "CHANGES_REQUESTED")
      return {
        label: "Changes requested",
        tone: "red",
        next: pr.mine
          ? "Address the requested changes, push, and re-request review."
          : `Waiting on ${who} to address the requested changes.`,
      };
    if (pr.review === "APPROVED")
      return parent
        ? {
            label: `Approved · after ${parent}`,
            tone: "amber",
            next: `Approved. Merge ${parent} first, then retarget this PR and merge it.`,
          }
        : { label: "Ready to merge", tone: "green", next: `Approved against ${pr.base}. Merge when CI is green.` };
    const blocked = parent && this.prs.get(pr.parent!)?.review !== "APPROVED";
    if (!pr.mine)
      return {
        label: "In review",
        tone: "blue",
        next: blocked
          ? `Open for review by ${who}. ${parent} below it needs approval first.`
          : `Open for review by ${who}. Review it if you are a reviewer.`,
      };
    return {
      label: "In review",
      tone: "blue",
      next: blocked
        ? `Waiting for review. ${parent} below it also needs approval first.`
        : "Waiting for review. Ping a reviewer if it has been idle.",
    };
  }

  /** Number of PRs in the subtrees under these PR numbers. */
  private treeSize(roots: number[]): number {
    return roots.reduce((sum, n) => sum + 1 + this.treeSize(this.prs.get(n)?.children ?? []), 0);
  }
}

/** A PR title without its conventional-commit prefix: "feat(api): add x" → "Add x". */
export function cleanTitle(title: string) {
  const t = title.replace(/^(\w+)(\([^)]*\))?!?:\s*/, "");
  return t.charAt(0).toUpperCase() + t.slice(1);
}
