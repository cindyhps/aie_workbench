import type { Project } from "@/lib/config";
import type { DocLink } from "@/lib/shared/types";
import type { CardPr, PrIndex } from "@/lib/client/pr-workspace";
import { COLUMN_TITLES, type Board, type Priority, type PrRef, type Task } from "@/lib/shared/kanban";

export type { CardPr, PrIndex };
export { COLUMN_TITLES, PRIORITIES } from "@/lib/shared/kanban";
export type { Board, Priority, PrRef, Task } from "@/lib/shared/kanban";

/* Kanban data model and the rules that keep it in step with GitHub and the journal. Pure logic, no React:
 * every method takes a board and returns a new one (or the same object when nothing changed). */

const RANK: Record<Priority, number> = { low: 0, medium: 1, high: 2 };

const COLUMNS = Object.keys(COLUMN_TITLES);

export const uid = () => Math.random().toString(36).slice(2, 10);
export const keyOf = (r: { repo: string; number: number }) => `${r.repo.toLowerCase()}#${r.number}`;
const prUrl = (repo: string, n: number) => `https://github.com/${repo}/pull/${n}`;
const PR_URL = /github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)/i;

/* Title comparison: words that say nothing about what a card is about, and short forms mapped to the words
 * document names use. Extend both lists for your team's vocabulary. */
// prettier-ignore
const STOP = new Set([
  "the", "and", "for", "with", "from", "into", "onto", "that", "this", "then", "than", "are", "was", "pr",
  "prs", "pull", "request", "review", "check", "update", "fix", "add", "feat", "chore", "to", "of", "in", "on",
  "at", "is", "it", "an", "by", "or", "be", "we", "do", "go", "my", "me",
]);
const SYNONYMS: Record<string, string> = {
  tech: "technical",
  doc: "documentation",
  docs: "documentation",
  document: "documentation",
  documents: "documentation",
  ppt: "presentation",
  slides: "presentation",
  deck: "presentation",
  spreadsheet: "sheet",
  sheets: "sheet",
};
const words = (text: string) =>
  new Set(
    text
      .toLowerCase()
      .replace(/#\d+/g, " ")
      .split(/[^a-z0-9]+/)
      .map((w) => SYNONYMS[w] ?? w)
      .filter((w) => w.length >= 2 && !STOP.has(w)),
  );
const overlap = (a: Set<string>, b: Set<string>) => [...a].filter((w) => b.has(w)).length;

export class KanbanService {
  constructor(private readonly projects: readonly Project[]) {}

  project(id: string) {
    return this.projects.find((p) => p.id === id);
  }

  /** A starter board for a first run: one example card per configured project. */
  sampleBoard(): Board {
    const cols: Record<string, Task[]> = Object.fromEntries(COLUMNS.map((c) => [c, []]));
    this.projects.forEach((p, i) =>
      cols[COLUMNS[i % 2]].push({
        id: `s${i}`,
        title: `Pick up ${p.name} where you left off`,
        priority: "medium",
        project: p.id,
      }),
    );
    return { order: [...COLUMNS], cols };
  }

  /** A saved board, upgraded to the current shape, or the sample board. */
  restore(saved: Board | null): Board {
    if (!saved?.order || !saved?.cols) return this.sampleBoard();
    /* Boards saved before "In review" existed get the column, placed just before Done. */
    if (!saved.cols.inReview) {
      saved.cols.inReview = [];
      const at = saved.order.indexOf("done");
      saved.order.splice(at < 0 ? saved.order.length : at, 0, "inReview");
    }
    return saved;
  }

  /** The form's link field: a PR URL, or "#123" for a PR in the task's project repository. */
  parsePr(link: string, projectId: string): PrRef | undefined {
    const m = PR_URL.exec(link);
    if (m) return { repo: m[1], number: Number(m[2]), url: prUrl(m[1], Number(m[2])) };
    const h = /^#?(\d+)$/.exec(link.trim());
    const repo = this.project(projectId)?.repo;
    if (h && repo) return { repo, number: Number(h[1]), url: prUrl(repo, Number(h[1])) };
  }

  /** PRs a card points at: its linked PR, or every "#123" in its title, read against the project's repository. */
  refsOf(t: Task): PrRef[] {
    if (t.pr) return [t.pr];
    const repo = this.project(t.project)?.repo;
    if (!repo) return [];
    return [...new Set([...t.title.matchAll(/#(\d+)/g)].map((m) => Number(m[1])))].map((n) => ({
      repo,
      number: n,
      url: prUrl(repo, n),
    }));
  }

  /** The project a PR belongs to by repository, when the chosen project is on another repository. */
  ownerOf(pr: PrRef, current: string) {
    const owners = this.projects.filter((p) => p.repo.toLowerCase() === pr.repo.toLowerCase());
    return owners.length && !owners.some((p) => p.id === current) ? owners[0].id : current;
  }

  /**
   * The journal document a card is about: at least two of the card's meaningful words, and 60% of them,
   * appear in the document's name. A document named after another project is never chosen. Best match
   * wins; on a tie, the most recently mentioned document (links arrive newest first).
   */
  documentFor(title: string, projectId: string, links: DocLink[]): DocLink | null {
    const a = words(title);
    if (a.size < 2) return null;
    const others = this.projects.filter((p) => p.id !== projectId).map((p) => new RegExp(p.history, "i"));
    const own = new RegExp(this.project(projectId)?.history ?? "$^", "i");
    let best: { link: DocLink; ratio: number; hits: number } | null = null;
    for (const link of links) {
      if (!own.test(link.text) && others.some((re) => re.test(link.text))) continue;
      const hits = overlap(a, words(link.text));
      const ratio = hits / a.size;
      if (hits < 2 || ratio < 0.6) continue;
      if (!best || ratio > best.ratio || (ratio === best.ratio && hits > best.hits)) best = { link, ratio, hits };
    }
    return best?.link ?? null;
  }

  /**
   * Links cards to journal documents. Cards about a PR, cards with a link the user set, and cards whose
   * matched link the user cleared are left alone; matched links follow a better document when one shows up.
   */
  linkDocuments(b: Board, links: DocLink[]): Board {
    let changed = false;
    const cols = Object.fromEntries(
      b.order.map((k) => [
        k,
        b.cols[k].map((t): Task => {
          if (t.pr || t.linkOff || (t.link && !t.linkAuto) || this.refsOf(t).length) return t;
          const doc = this.documentFor(t.title, t.project, links);
          if (!doc) {
            if (!t.linkAuto) return t;
            changed = true;
            const { link: _link, linkTitle: _title, linkAuto: _auto, ...rest } = t;
            return rest;
          }
          if (t.link === doc.url && t.linkTitle === doc.text) return t;
          changed = true;
          return { ...t, link: doc.url, linkTitle: doc.text, linkAuto: true };
        }),
      ]),
    );
    return changed ? { ...b, cols } : b;
  }

  /**
   * Keeps the board in step with GitHub. A PR "gets a card" when it is open and mine, or someone else's that
   * I review, and I have not deleted its card. Each such PR ends up with exactly one card:
   * - A card I linked to the PR through the form is that card; otherwise the synced card is.
   * - Older cards about the same PR are removed, and the kept card takes their higher priority and due date:
   *   a card whose title names just that PR ("Review PR #260") is replaced by the synced card in place,
   *   a card naming several PRs that all have cards is removed, and a card restating the PR title is removed.
   * - Cards with the same title in the same project are merged.
   * - A linked card whose PR is no longer open (merged or closed) moves to Done.
   * - New synced cards go to the top of In review, in stack order.
   * Repositories that did not load are left alone.
   */
  syncPullRequests(b: Board, idx: PrIndex): Board {
    const dismissed = new Set(b.dismissed ?? []);
    const synced = idx.order.filter(
      (k) => (idx.prs[k].mine || idx.prs[k].reviewing) && idx.prs[k].project && !dismissed.has(k),
    );
    const live = new Set(synced);
    const repoOf = (key: string) => {
      const r = key.slice(0, key.lastIndexOf("#"));
      return this.projects.find((p) => p.repo.toLowerCase() === r)?.repo ?? r;
    };
    const makeCard = (key: string, base?: Task): Task => {
      const pr = idx.prs[key];
      const card: Task = {
        id: `pr-${key}`,
        title: pr.title,
        priority: base?.priority ?? "medium",
        project: pr.project!,
        auto: "pr",
        pr: { repo: repoOf(key), number: pr.number, url: pr.url },
      };
      if (base?.due) card.due = base.due;
      return card;
    };

    const cards = b.order.flatMap((k) => b.cols[k]);
    /* The card that stands for each PR: one I linked myself first, then a synced one. */
    const holder = new Map<string, Task>();
    for (const t of cards) if (t.pr && !t.auto && !holder.has(keyOf(t.pr))) holder.set(keyOf(t.pr), t);
    for (const t of cards) if (t.pr && t.auto && !holder.has(keyOf(t.pr))) holder.set(keyOf(t.pr), t);

    const removed = new Set<string>();
    const replace = new Map<string, Task>();
    const patch = new Map<string, Partial<Task>>();
    /** Removes `t`, carrying its higher priority and due date over to `kept`. */
    const absorb = (kept: Task, t: Task) => {
      removed.add(t.id);
      const p = patch.get(kept.id) ?? {};
      if (RANK[t.priority] > RANK[p.priority ?? kept.priority]) p.priority = t.priority;
      if (t.due && !(p.due ?? kept.due)) p.due = t.due;
      patch.set(kept.id, p);
    };
    const restates = (title: string, prTitle: string) => {
      const a = words(title);
      return a.size >= 3 && overlap(a, words(prTitle)) / a.size >= 0.75;
    };

    const titles = new Map<string, Task>();
    for (const t of cards) {
      if (t.id.startsWith("prdev-")) {
        removed.add(t.id);
        continue;
      } /* old grouped "PR development" cards */
      const title = `${t.project}|${t.title.trim().toLowerCase()}`;
      if (t.pr && holder.get(keyOf(t.pr)) === t) {
        if (!titles.has(title)) titles.set(title, t);
        continue;
      }
      const same = titles.get(title);
      if (same) {
        absorb(same, t);
        continue;
      }
      titles.set(title, t);
      if (t.pr) {
        absorb(holder.get(keyOf(t.pr))!, t);
        continue;
      }
      const keys = this.refsOf(t).map(keyOf);
      if (keys.length === 1 && live.has(keys[0])) {
        const h = holder.get(keys[0]);
        if (h) absorb(h, t);
        else {
          const card = makeCard(keys[0], t);
          holder.set(keys[0], card);
          replace.set(t.id, card);
        }
        continue;
      }
      if (keys.length > 1 && keys.every((k) => holder.has(k) || live.has(k))) {
        removed.add(t.id);
        continue;
      }
      if (!keys.length) {
        const twin = synced.find((k) => idx.prs[k].project === t.project && restates(t.title, idx.prs[k].title));
        if (!twin) continue;
        const h = holder.get(twin);
        if (h) absorb(h, t);
        else {
          const card = makeCard(twin, t);
          holder.set(twin, card);
          replace.set(t.id, card);
        }
      }
    }

    const loaded = new Set(idx.repos);
    const cols: Record<string, Task[]> = {};
    const toDone: Task[] = [];
    for (const k of b.order) {
      cols[k] = [];
      for (const t of b.cols[k]) {
        if (removed.has(t.id)) continue;
        const base = replace.get(t.id) ?? t;
        const next = patch.has(base.id) ? { ...base, ...patch.get(base.id) } : base;
        const gone = next.pr && loaded.has(next.pr.repo.toLowerCase()) && !idx.prs[keyOf(next.pr)];
        if (gone && k !== "done" && b.order.includes("done")) toDone.push(next);
        else cols[k].push(next);
      }
    }
    if (toDone.length) cols.done = [...toDone, ...cols.done];

    const added = synced.filter((k) => !holder.has(k)).map((k) => makeCard(k));
    if (added.length) {
      const to = cols.inReview ? "inReview" : b.order[0];
      cols[to] = [...added, ...cols[to]];
    }

    const next = { ...b, cols };
    return JSON.stringify(next) === JSON.stringify(b) ? b : next;
  }

  /** Moves a card. `index` counts visible cards only (a filter may hide some), so it is mapped to the full list. */
  static moveCard(b: Board, id: string, from: string, to: string, index: number, visible: (t: Task) => boolean): Board {
    const task = b.cols[from].find((t) => t.id === id);
    if (!task) return b;
    const cols = { ...b.cols, [from]: b.cols[from].filter((t) => t.id !== id) };
    const dest = [...cols[to]];
    const shown = dest.filter(visible);
    const at =
      index >= shown.length
        ? shown.length
          ? dest.indexOf(shown[shown.length - 1]) + 1
          : dest.length
        : dest.indexOf(shown[index]);
    dest.splice(at, 0, task);
    return { ...b, cols: { ...cols, [to]: dest } };
  }

  static moveColumn(b: Board, id: string, index: number): Board {
    const order = b.order.filter((k) => k !== id);
    order.splice(index, 0, id);
    return { ...b, order };
  }

  /** Adds a new card to the top of a column, or replaces an edited one. An edited card moves to the top of
   *  its column, so the visible part shows what changed last. */
  static saveTask(b: Board, task: Task, col: string, isNew: boolean): Board {
    const cols = { ...b.cols };
    if (isNew) cols[col] = [task, ...cols[col]];
    else
      for (const k of b.order)
        if (cols[k].some((t) => t.id === task.id)) cols[k] = [task, ...cols[k].filter((t) => t.id !== task.id)];
    return { ...b, cols };
  }

  /** Removes a card. A deleted synced PR card is remembered, so the next sync does not add it back. */
  static removeTask(b: Board, task: Task): Board {
    const key = task.auto && task.pr ? keyOf(task.pr) : "";
    return {
      ...b,
      cols: Object.fromEntries(b.order.map((k) => [k, b.cols[k].filter((t) => t.id !== task.id)])),
      dismissed: key ? [...new Set([...(b.dismissed ?? []), key])] : b.dismissed,
    };
  }

  static allTasks(b: Board): Task[] {
    return b.order.flatMap((k) => b.cols[k]);
  }

  /** The column a card is in, if any. */
  static columnOf(b: Board, taskId: string) {
    return b.order.find((k) => b.cols[k].some((t) => t.id === taskId));
  }

  /** Card count per project id, plus `all`. */
  static countByProject(b: Board, projectIds: readonly string[]): Record<string, number> {
    const tasks = KanbanService.allTasks(b);
    return Object.fromEntries([
      ["all", tasks.length],
      ...projectIds.map((id) => [id, tasks.filter((t) => t.project === id).length]),
    ]);
  }
}
