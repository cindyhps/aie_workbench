/* Data shapes returned by the /api routes. Shared by the server services that build them and the
 * components that render them, so both sides stay in step. Types only: safe to import anywhere. */

/* ---------- GitHub ---------- */
export type PullRequest = {
  number: number;
  title: string;
  url: string;
  head: string;
  base: string;
  author: string;
  isDraft: boolean;
  review: "APPROVED" | "CHANGES_REQUESTED" | "REVIEW_REQUIRED" | "";
  updatedAt: string;
  additions: number;
  deletions: number;
};
/** GET /api/prs. `reviewing`: open PRs by others that I reviewed or was asked to review. */
export type RepoPullRequests = {
  repo: string;
  login: string;
  prs: PullRequest[];
  reviewing: number[];
  cached: boolean;
  fetchedAt: string;
  project: string;
};

/* ---------- Journal ---------- */
/** One day of the Daily Update journal. `refined` is the polished copy, when one matches the current text. */
export type JournalEntry = {
  date: string;
  labels: string[];
  status: "draft" | "final";
  source: string;
  /** True when /daily-update added to the Google Doc's text for this day (the doc lines are all kept). */
  extendsDoc: boolean;
  body: string;
  refined: string | null;
};
export type DocLink = { text: string; url: string; date: string };

/* ---------- Calendar ---------- */
export type CalendarEvent = {
  id: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  location: string;
  meetLink: string;
  htmlLink: string;
  response: string;
  eventType: string;
  attendees: number;
  organizer: string;
};
export type CalendarData = { syncedAt: string | null; events: CalendarEvent[] };

/* ---------- Recent page ---------- */
export type TodayJournal = {
  date: string;
  labels: string[];
  status: string;
  highlights: { text: string; children: string[] }[];
  followUps: string[];
};
export type TodaySession = { id: string; folder: string; at: string; prompt: string };

/* ---------- Project history ---------- */
export type HistoryItem =
  | {
      kind: "pr";
      at: string;
      event: "opened" | "merged" | "closed";
      number: number;
      title: string;
      url: string;
      open: boolean;
    }
  | { kind: "session"; at: string; start: string; folder: string; first: string; last: string; prompts: number }
  | { kind: "journal"; at: string; lines: string[] };
export type HistoryDay = { date: string; items: HistoryItem[] };
export type HistoryStats = { open: number; merged: number; sessions: number; journalDays: number };
export type ProjectHistory = {
  project: string;
  days: HistoryDay[];
  errors: string[];
  stats: HistoryStats;
  windowDays: number;
};

/* ---------- Skills ---------- */
export type Skill = {
  name: string;
  description: string;
  category: string;
  path: string;
  files: number;
  scripts: number;
  lines: number;
  updatedAt: string;
  /** All-time uses: session logs plus the per-day counts saved in SQLite. */
  uses: number;
  lastUsed: string | null;
  /** Uses per week for the last 8 weeks, oldest first. */
  weekly: number[];
};
export type SkillDetail = { name: string; path: string; text: string; files: string[] };

/* ---------- Connectors ---------- */
export type ConnectorStatus = "ok" | "auth" | "error" | "missing";
export type ConnectAction =
  { kind: "url"; url: string; hint: string } | { kind: "command"; command: string; hint: string };
export type ConnectorDef = {
  id: string;
  name: string;
  provider: string;
  usedBy: string[];
  probe: { kind: "mcp"; server: string } | { kind: "gh" };
  connect: ConnectAction;
};
export type ConnectorCheck = { status: ConnectorStatus; detail: string; at: string };
export type ConnectorState = ConnectorDef & {
  last: ConnectorCheck | null;
  since: string | null;
  uptime: number | null;
  history: ConnectorCheck[];
};
export type ConnectorsPayload = { connectors: ConnectorState[]; checking: boolean; autoCheckMinutes: number };
