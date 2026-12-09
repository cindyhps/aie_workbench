import { projects } from "../config";
import type { PullRequest, RepoPullRequests } from "../shared/types";
import { TtlCache } from "./core/cache";
import { Command } from "./core/command";
import { env } from "./env";
import { prHistory } from "./pr-history";

/** A PR I authored, in any state, as Project history needs it. */
export type AuthoredPr = {
  number: number;
  title: string;
  url: string;
  state: string;
  createdAt: string;
  mergedAt: string | null;
  closedAt: string | null;
  headRefName: string;
  baseRefName: string;
};

/**
 * GitHub through the `gh` CLI, signed in with the user's own account (`gh auth login`). Only repositories
 * listed in config/workbench.json can be queried. Results are cached briefly to stay inside rate limits.
 */
export class GitHubClient {
  private readonly gh = new Command("gh", 20_000);
  private readonly openCache = new TtlCache<Omit<RepoPullRequests, "cached" | "fetchedAt" | "project">>(
    env.prCacheSeconds * 1000,
  );
  private readonly authoredCache = new TtlCache<AuthoredPr[]>(5 * 60_000);
  private readonly allowed = new Set(projects.map((p) => p.repo));

  private assertAllowed(repo: string) {
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !this.allowed.has(repo)) throw new Error("Unknown repository.");
  }

  private async json<T>(args: string[]): Promise<T> {
    return JSON.parse(await this.gh.output(args)) as T;
  }

  /** Open PRs (by anyone) in a repository, my login, and the PRs by others that I review. */
  async openPullRequests(repo: string, force = false): Promise<Omit<RepoPullRequests, "project">> {
    this.assertAllowed(repo);
    const hit = force ? undefined : this.openCache.get(repo);
    if (hit) return { ...hit.value, cached: true, fetchedAt: new Date(hit.at).toISOString() };

    const involved = (query: string) =>
      this.json<{ number: number }[]>([
        "pr",
        "list",
        "-R",
        repo,
        "--state",
        "open",
        "--limit",
        "200",
        "--search",
        query,
        "--json",
        "number",
      ])
        .then((list) => list.map((pr) => pr.number))
        .catch(() => [] as number[]);
    const [login, raw, reviewed, requested] = await Promise.all([
      this.gh.output(["api", "user", "--jq", ".login"]),
      this.json<Record<string, any>[]>([
        "pr",
        "list",
        "-R",
        repo,
        "--state",
        "open",
        "--limit",
        "300",
        "--json",
        "number,title,url,headRefName,baseRefName,author,isDraft,reviewDecision,updatedAt,additions,deletions",
      ]),
      involved("reviewed-by:@me -author:@me"),
      involved("review-requested:@me -author:@me"),
    ]);
    const prs: PullRequest[] = raw.map((pr) => ({
      number: pr.number,
      title: pr.title,
      url: pr.url,
      head: pr.headRefName,
      base: pr.baseRefName,
      author: pr.author?.login ?? "",
      isDraft: !!pr.isDraft,
      review: pr.reviewDecision ?? "",
      updatedAt: pr.updatedAt,
      additions: pr.additions ?? 0,
      deletions: pr.deletions ?? 0,
    }));
    const reviewing = [...new Set([...reviewed, ...requested])].sort((a, b) => a - b);
    const entry = this.openCache.set(repo, { repo, login: login.trim(), prs, reviewing });
    /* Status history is recorded in the background; a failure there never fails the PR list. */
    void prHistory.record(repo, prs, (r, n) => this.finalState(r, n)).catch(() => {});
    return { ...entry.value, cached: false, fetchedAt: new Date(entry.at).toISOString() };
  }

  /** Whether a PR that left the open list was merged or closed. */
  private async finalState(repo: string, number: number): Promise<"Merged" | "Closed" | "Open"> {
    const { state } = await this.json<{ state: string }>(["pr", "view", String(number), "-R", repo, "--json", "state"]);
    return state === "MERGED" ? "Merged" : state === "CLOSED" ? "Closed" : "Open";
  }

  /** My PRs in a repository, every state (newest 150). */
  async authoredPullRequests(repo: string, force = false): Promise<AuthoredPr[]> {
    this.assertAllowed(repo);
    const hit = force ? undefined : this.authoredCache.get(repo);
    if (hit) return hit.value;
    const prs = await this.json<AuthoredPr[]>([
      "pr",
      "list",
      "-R",
      repo,
      "--state",
      "all",
      "--author",
      "@me",
      "--limit",
      "150",
      "--json",
      "number,title,url,state,createdAt,mergedAt,closedAt,headRefName,baseRefName",
    ]);
    return this.authoredCache.set(repo, prs).value;
  }
}

export const github = new GitHubClient();
