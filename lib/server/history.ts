import { config, OTHER, type Project } from "../config";
import { escapeRegex, outlineRows } from "../shared/markdown";
import { isoDay } from "../shared/format";
import type { HistoryItem, ProjectHistory } from "../shared/types";
import { github, type GitHubClient } from "./github";
import { journal, type JournalRepository } from "./journal";
import { sessionLogs, type SessionLogReader } from "./sessions";
import { env } from "./env";

type Row = ReturnType<typeof outlineRows>[number];

/**
 * Project history: a day-by-day timeline of one project over the last `windowDays`, built from three
 * read-only sources: my pull requests (opened, merged, closed), the Claude Code sessions tied to the
 * project, and the journal lines that mention it. A failing source is reported in `errors`, not thrown.
 * "other" is the catch-all: no PRs, and the sessions and journal lines that no configured project claims.
 */
export class ProjectHistoryService {
  /** Most journal lines kept per day. */
  private static readonly LINES_PER_DAY = 6;

  constructor(
    private readonly gh: GitHubClient = github,
    private readonly sessions: SessionLogReader = sessionLogs,
    private readonly entries: JournalRepository = journal,
    private readonly windowDays = env.historyDays,
  ) {}

  async build(projectId: string, force = false): Promise<ProjectHistory> {
    if (projectId === OTHER.id) return this.buildOther();
    const project = config.findProject(projectId);
    const topic = new RegExp(project.history, "i");
    const since = Date.now() - this.windowDays * 86_400_000;
    const errors: string[] = [];

    const prs = await this.pullRequests(project, since, force).catch((error) => {
      errors.push("GitHub: " + (error instanceof Error ? error.message : "could not read pull requests"));
      return { items: [] as HistoryItem[], open: 0, merged: 0 };
    });
    const sessions = this.sessionItems(
      (s) => topic.test(s.folder) || topic.test(s.last) || s.prompts.some((p) => topic.test(p)),
      since,
    );
    let notes: HistoryItem[] = [];
    try {
      notes = this.journalItems(isoDay(new Date(since)), (rows, labels) =>
        this.projectLines(project, topic, rows, labels),
      );
    } catch {
      errors.push("Journal: could not read entries");
    }

    return {
      project: project.id,
      days: ProjectHistoryService.byDay([...prs.items, ...sessions, ...notes]),
      errors,
      stats: { open: prs.open, merged: prs.merged, sessions: sessions.length, journalDays: notes.length },
      windowDays: this.windowDays,
    };
  }

  /** Work outside every configured project: sessions and journal lines that match no project's topic. */
  private buildOther(): ProjectHistory {
    const topics = config.projects.map((p) => new RegExp(p.history, "i"));
    const claimed = (text: string) => topics.some((t) => t.test(text));
    const since = Date.now() - this.windowDays * 86_400_000;
    const errors: string[] = [];
    const sessions = this.sessionItems(
      (s) => !claimed(s.folder) && !claimed(s.last) && !s.prompts.some(claimed),
      since,
    );
    let notes: HistoryItem[] = [];
    try {
      notes = this.journalItems(isoDay(new Date(since)), (rows) => {
        /* A top-level item counts when neither it nor anything nested under it names a project. */
        const top = Math.min(...rows.map((r) => r.indent));
        const picked: string[] = [];
        rows.forEach((r, i) => {
          if (r.indent !== top) return;
          let end = i + 1;
          while (end < rows.length && rows[end].indent > top) end++;
          const block = rows.slice(i, end).map((x) => x.text);
          if (!block.some(claimed)) picked.push(...block);
        });
        return picked;
      });
    } catch {
      errors.push("Journal: could not read entries");
    }
    return {
      project: OTHER.id,
      days: ProjectHistoryService.byDay([...sessions, ...notes]),
      errors,
      stats: { open: 0, merged: 0, sessions: sessions.length, journalDays: notes.length },
      windowDays: this.windowDays,
    };
  }

  private async pullRequests(project: Project, since: number, force: boolean) {
    const match = project.match ? new RegExp(project.match, "i") : null;
    const items: HistoryItem[] = [];
    let open = 0,
      merged = 0;
    for (const pr of await this.gh.authoredPullRequests(project.repo, force)) {
      if (match && ![pr.title, pr.headRefName, pr.baseRefName].some((s) => match.test(s))) continue;
      const base = { kind: "pr" as const, number: pr.number, title: pr.title, url: pr.url, open: pr.state === "OPEN" };
      if (base.open) open++;
      if (Date.parse(pr.createdAt) >= since) items.push({ ...base, event: "opened", at: pr.createdAt });
      if (pr.mergedAt && Date.parse(pr.mergedAt) >= since) {
        merged++;
        items.push({ ...base, event: "merged", at: pr.mergedAt });
      } else if (pr.state === "CLOSED" && pr.closedAt && Date.parse(pr.closedAt) >= since)
        items.push({ ...base, event: "closed", at: pr.closedAt });
    }
    return { items, open, merged };
  }

  /** Sessions since `since` that `keep` accepts (by folder, last answer, or prompts). */
  private sessionItems(
    keep: (s: { folder: string; last: string; prompts: string[] }) => boolean,
    since: number,
  ): HistoryItem[] {
    return this.sessions
      .since(since)
      .filter(keep)
      .map((s) => ({
        kind: "session",
        at: s.end,
        start: s.start,
        folder: s.folder,
        first: s.first,
        last: s.last,
        prompts: s.prompts.length,
      }));
  }

  /** One journal item per day since `sinceDay`, with the lines `pick` chooses from that day's outline. */
  private journalItems(sinceDay: string, pick: (rows: Row[], labels: string[]) => string[]): HistoryItem[] {
    const out: HistoryItem[] = [];
    for (const entry of this.entries.list()) {
      if (entry.date < sinceDay) break;
      const rows = outlineRows(entry.refined ?? entry.body);
      const lines = rows.length
        ? [...new Set(pick(rows, entry.labels))].slice(0, ProjectHistoryService.LINES_PER_DAY)
        : [];
      if (lines.length) out.push({ kind: "journal", at: `${entry.date}T23:59:59`, lines });
    }
    return out;
  }

  /** Journal lines that mention the project; a matching heading brings the lines nested under it. */
  private projectLines(project: Project, topic: RegExp, rows: Row[], labels: string[]) {
    const label = new RegExp(`${project.history}|${escapeRegex(project.short)}`, "i");
    const max = ProjectHistoryService.LINES_PER_DAY;
    const picked: string[] = [];
    const pick = (text: string) => {
      if (picked.length < max && !picked.includes(text)) picked.push(text);
    };
    rows.forEach((r, i) => {
      if (!topic.test(r.text) || picked.length >= max) return;
      pick(r.text);
      for (let j = i + 1; j < rows.length && rows[j].indent > r.indent; j++) pick(rows[j].text);
    });
    /* Fall back to the day's top items only when the day's label names this project alone (not "A & B"). */
    if (!picked.length && labels.some((l) => label.test(l) && !/&| and /i.test(l))) {
      const top = Math.min(...rows.map((r) => r.indent));
      rows
        .filter((r) => r.indent === top)
        .slice(0, 4)
        .forEach((r) => pick(r.text));
    }
    return picked;
  }

  /** Groups items by local day, newest day first; within a day the journal summary leads, then newest events. */
  static byDay(items: HistoryItem[]) {
    const days = new Map<string, HistoryItem[]>();
    for (const item of items) {
      const day = item.kind === "journal" ? item.at.slice(0, 10) : isoDay(new Date(item.at));
      days.set(day, [...(days.get(day) ?? []), item]);
    }
    return [...days.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([date, list]) => ({
        date,
        items: list.sort((a, b) => (a.kind === "journal" ? -1 : b.kind === "journal" ? 1 : b.at.localeCompare(a.at))),
      }));
  }
}

export const projectHistory = new ProjectHistoryService();
