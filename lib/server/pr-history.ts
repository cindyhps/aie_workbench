import type { PullRequest } from "../shared/types";
import { WorkbenchDatabase } from "./core/database";
import { TextHistory } from "./core/text-history";

/* PR status history. Every fresh open-PR list from GitHub is compared with the last status seen for each PR,
 * and each change becomes one text line ("#255 "Title": In review → Approved"). A PR that leaves the open
 * list is looked up once to tell merged from closed. Two small tables:
 *
 * - pr_status: the last status seen per PR (one row per PR, overwritten).
 * - pr_history: the change lines, kept for a year (see core/text-history.ts). Subject: "owner/repo#12". */

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS pr_status (
    repo TEXT NOT NULL,
    number INTEGER NOT NULL,
    title TEXT NOT NULL,
    author TEXT NOT NULL,
    status TEXT NOT NULL,
    seen_at TEXT NOT NULL,
    PRIMARY KEY (repo, number)
  );
`;

/** Status words used in the lines. Open states come from the PR list; the last two from a lookup. */
export type PrStatus = "Draft" | "Open" | "In review" | "Changes requested" | "Approved" | "Merged" | "Closed";
const OPEN_STATES = new Set<PrStatus>(["Draft", "Open", "In review", "Changes requested", "Approved"]);

/** Finds the final state of a PR that left the open list; null when it cannot be told (offline, etc.). */
export type FinalStateLookup = (repo: string, number: number) => Promise<"Merged" | "Closed" | "Open" | null>;

type Row = { number: number; title: string; author: string; status: PrStatus };

export function prStatus(pr: Pick<PullRequest, "isDraft" | "review">): PrStatus {
  if (pr.isDraft) return "Draft";
  if (pr.review === "APPROVED") return "Approved";
  if (pr.review === "CHANGES_REQUESTED") return "Changes requested";
  if (pr.review === "REVIEW_REQUIRED") return "In review";
  return "Open";
}

const subject = (repo: string, n: number) => `${repo}#${n}`;
const label = (n: number, title: string) => `#${n} "${title.trim()}"`;

export class PrHistory {
  private readonly log = new TextHistory("pr_history", "pr");
  /** Repositories being recorded right now, so two quick refreshes never log the same change twice. */
  private readonly busy = new Set<string>();

  private get db() {
    return WorkbenchDatabase.schema(SCHEMA);
  }

  /**
   * Records the open PRs of a repository as just fetched. The first time a repository is seen its PRs are
   * stored without lines (one summary line instead), so starting to track does not flood the history.
   */
  async record(repo: string, prs: PullRequest[], lookup: FinalStateLookup) {
    if (this.busy.has(repo)) return 0;
    this.busy.add(repo);
    try {
      return await this.compare(repo, prs, lookup);
    } finally {
      this.busy.delete(repo);
    }
  }

  private async compare(repo: string, prs: PullRequest[], lookup: FinalStateLookup) {
    const db = this.db;
    const known = new Map(
      (
        db.prepare("SELECT number, title, author, status FROM pr_status WHERE repo = ?").all(repo) as unknown as Row[]
      ).map((r) => [r.number, r]),
    );
    const first = known.size === 0;
    const lines: { subject: string; line: string }[] = [];
    const now = new Date().toISOString();
    const upsert = db.prepare(
      "INSERT INTO pr_status (repo, number, title, author, status, seen_at) VALUES (?, ?, ?, ?, ?, ?) " +
        "ON CONFLICT (repo, number) DO UPDATE SET title = excluded.title, author = excluded.author, " +
        "status = excluded.status, seen_at = excluded.seen_at",
    );

    const open = new Set<number>();
    for (const pr of prs) {
      open.add(pr.number);
      const status = prStatus(pr);
      const was = known.get(pr.number);
      if (!first && !was)
        lines.push({
          subject: subject(repo, pr.number),
          line: `${label(pr.number, pr.title)} opened (${status}) by ${pr.author}`,
        });
      else if (was && was.status !== status)
        lines.push({
          subject: subject(repo, pr.number),
          line: `${label(pr.number, pr.title)}: ${was.status} → ${status}`,
        });
      upsert.run(repo, pr.number, pr.title, pr.author, status, now);
    }
    if (first && prs.length) lines.push({ subject: repo, line: `Started tracking ${prs.length} open PRs` });

    /* PRs that were open last time and are gone now: merged or closed. Looked up outside the list call. */
    const gone = [...known.values()].filter((r) => OPEN_STATES.has(r.status) && !open.has(r.number));
    for (const r of gone) {
      const final = await lookup(repo, r.number).catch(() => null);
      if (!final || final === "Open") continue;
      lines.push({ subject: subject(repo, r.number), line: `${label(r.number, r.title)}: ${r.status} → ${final}` });
      upsert.run(repo, r.number, r.title, r.author, final, now);
    }
    this.log.add(lines, now);
    return lines.length;
  }

  /** Newest lines first: for one PR (`repo` + `number`), one repository, or everything. */
  list({ repo, number, limit }: { repo?: string | null; number?: number | null; limit?: number } = {}) {
    if (repo && number) return this.log.list({ subject: subject(repo, number), limit });
    if (repo) return this.log.list({ subject: `${repo}#`, prefix: true, limit });
    return this.log.list({ limit });
  }
}

export const prHistory = new PrHistory();
