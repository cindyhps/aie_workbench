import { config, type Project } from "../config";
import { escapeRegex, outlineRows } from "../shared/markdown";
import { isoDay } from "../shared/format";
import type { HistoryItem, ProjectHistory } from "../shared/types";
import { github, type GitHubClient } from "./github";
import { journal, type JournalRepository } from "./journal";
import { sessionLogs, type SessionLogReader } from "./sessions";
import { env } from "./env";

/**
 * Project history: a day-by-day timeline of one project over the last `windowDays`, built from three
 * read-only sources: my pull requests (opened, merged, closed), the Claude Code sessions tied to the
 * project, and the journal lines that mention it. A failing source is reported in `errors`, not thrown.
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
    const project = config.findProject(projectId);
    const topic = new RegExp(project.history, "i");
    const since = Date.now() - this.windowDays * 86_400_000;
    const errors: string[] = [];

    const prs = await this.pullRequests(project, since, force).catch((error) => {
      errors.push("GitHub: " + (error instanceof Error ? error.message : "could not read pull requests"));
      return { items: [] as HistoryItem[], open: 0, merged: 0 };
    });
    const sessions = this.sessionItems(topic, since);
    let notes: HistoryItem[] = [];
    try {
      notes = this.journalItems(project, topic, isoDay(new Date(since)));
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

  /** Sessions whose folder or prompts mention the project. */
  private sessionItems(topic: RegExp, since: number): HistoryItem[] {
    return this.sessions
      .since(since)
      .filter((s) => topic.test(s.folder) || topic.test(s.last) || s.prompts.some((p) => topic.test(p)))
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

  /** Journal lines that mention the project; a matching heading brings the lines nested under it. */
  private journalItems(project: Project, topic: RegExp, sinceDay: string): HistoryItem[] {
    const label = new RegExp(`${project.history}|${escapeRegex(project.short)}`, "i");
    const max = ProjectHistoryService.LINES_PER_DAY;
    const out: HistoryItem[] = [];
    for (const entry of this.entries.list()) {
      if (entry.date < sinceDay) break;
      const rows = outlineRows(entry.refined ?? entry.body);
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
      if (!picked.length && entry.labels.some((l) => label.test(l) && !/&| and /i.test(l))) {
        const top = Math.min(...rows.map((r) => r.indent));
        rows
          .filter((r) => r.indent === top)
          .slice(0, 4)
          .forEach((r) => pick(r.text));
      }
      if (picked.length) out.push({ kind: "journal", at: `${entry.date}T23:59:59`, lines: picked });
    }
    return out;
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
