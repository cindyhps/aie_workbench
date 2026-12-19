import { projects, type Project } from "@/lib/config";
import { PrStack, cleanTitle, type Tone } from "@/lib/shared/pr-stack";
import type { RepoPullRequests } from "@/lib/shared/types";

/* Everything the views derive from the loaded GitHub data: one PR stack per project, the latest PRs for the
 * Recent page, and the PR index the Kanban sync uses. Pure logic, no React: build one with the raw data from
 * usePullRequests() and read from it. */

/** "all", a project id, or "other" (no PRs): which projects the Develop page shows. */
export type Scope = "all" | (string & {});

/** One project's share of the loaded PRs. `stack` is null until its repository answers or when it failed. */
export type ProjectPrs = { project: Project; data: RepoPullRequests | null; error: string; stack: PrStack | null };

/** A row in the Recent page's "Latest pull requests". */
export type RecentPr = {
  number: number;
  title: string;
  url: string;
  label: string;
  tone: Tone;
  project: string;
  projectShort: string;
  /** "you" for my own PRs, otherwise the GitHub login. */
  author: string;
  updatedAt: string;
};

/** An open PR as GitHub reports it. `project` is the project whose stack shows it, or null when no
 *  project's filter matches. `reviewing`: someone else's PR that I reviewed or was asked to review. */
export type CardPr = {
  number: number;
  title: string;
  url: string;
  label: string;
  tone: string;
  project: string | null;
  mine: boolean;
  reviewing: boolean;
  author: string;
};

/** Every open PR in the loaded repositories, keyed by "owner/repo#number" (lower case); `order` is stack order. */
export type PrIndex = { repos: string[]; prs: Record<string, CardPr>; order: string[] };

export const prKey = (repo: string, number: number) => `${repo.toLowerCase()}#${number}`;

export class PrWorkspace {
  /** One entry per configured project, in config order. */
  readonly groups: readonly ProjectPrs[];

  constructor(
    private readonly byRepo: Record<string, RepoPullRequests>,
    private readonly errors: Record<string, string>,
  ) {
    this.groups = projects.map((project) => {
      const data = byRepo[project.repo] ?? null;
      const stack = data ? PrStack.build(data.prs, data.login, project.match) : null;
      return { project, data, error: errors[project.repo] ?? "", stack };
    });
  }

  /** True once at least one repository answered. */
  get live() {
    return Object.keys(this.byRepo).length > 0;
  }

  /** The error to show when no repository answered at all, or "". */
  get error() {
    return this.live ? "" : (Object.values(this.errors)[0] ?? "");
  }

  /** The group for a project id, or the first project's group. */
  group(projectId: string) {
    return this.groups.find((g) => g.project.id === projectId) ?? this.groups[0];
  }

  /** The groups a scope shows. */
  inScope(scope: Scope) {
    return scope === "all" ? this.groups : this.groups.filter((g) => g.project.id === scope);
  }

  /** The most recently updated open PRs across every project. A PR shown by two projects counts once. */
  recent(limit = 3): RecentPr[] {
    const seen = new Set<string>();
    const rows: RecentPr[] = [];
    for (const { project, stack } of this.groups) {
      for (const item of stack?.prs.values() ?? []) {
        const key = prKey(project.repo, item.number);
        if (seen.has(key)) continue;
        seen.add(key);
        const state = stack!.state(item);
        rows.push({
          number: item.number,
          title: cleanTitle(item.title),
          url: item.url,
          label: state.label,
          tone: state.tone,
          project: project.id,
          projectShort: project.short,
          author: item.mine ? "you" : item.author,
          updatedAt: item.updatedAt,
        });
      }
    }
    return rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, limit);
  }

  /** Every open PR for the Kanban sync, or null before any repository answered. */
  kanbanIndex(): PrIndex | null {
    const prs: Record<string, CardPr> = {};
    const order: string[] = [];
    for (const { project, data, stack } of this.groups) {
      if (!stack) continue;
      const reviewing = new Set(data?.reviewing ?? []);
      for (const n of stack.order()) {
        const key = prKey(project.repo, n);
        if (prs[key]) continue;
        const item = stack.get(n)!;
        const state = stack.state(item);
        prs[key] = {
          number: n,
          title: cleanTitle(item.title),
          url: item.url,
          label: state.label,
          tone: state.tone,
          project: project.id,
          mine: item.mine,
          reviewing: !item.mine && reviewing.has(n),
          author: item.author,
        };
        order.push(key);
      }
    }
    /* PRs no project's filter matches still count as open, so cards linked to them are not moved to Done. */
    for (const data of Object.values(this.byRepo)) {
      for (const item of data.prs) {
        prs[prKey(data.repo, item.number)] ??= {
          number: item.number,
          title: cleanTitle(item.title),
          url: item.url,
          label: item.isDraft ? "Draft" : "Open",
          tone: item.isDraft ? "grey" : "blue",
          project: null,
          mine: item.author === data.login,
          reviewing: false,
          author: item.author,
        };
      }
    }
    const repos = Object.values(this.byRepo).map((data) => data.repo.toLowerCase());
    return repos.length ? { repos, prs, order } : null;
  }
}
