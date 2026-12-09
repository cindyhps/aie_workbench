import raw from "../config/workbench.json";

/* App configuration shared by the browser and the server. Values come from config/workbench.json
 * (git-ignored; created from workbench.example.json by `npm run setup`). Server-only settings such as
 * folders and timeouts live in environment variables instead: see lib/server/env.ts and .env.example. */

export type Project = {
  /** Stable id used in URLs and saved board data. Lower case, no spaces. */
  id: string;
  name: string;
  /** Short label for chips and tags. */
  short: string;
  /** GitHub repository as "owner/name". */
  repo: string;
  /** Optional case-insensitive regex source that picks this project's PRs by title, head, or base branch.
   *  Leave it out when the whole repository belongs to the project. Stacked parents and children of
   *  matching PRs are always included so a stack is never cut in half. */
  match?: string;
  /** Regex source that ties Claude Code sessions (folder and prompts) and journal lines to the project. */
  history: string;
  description: string;
  /** "Start here" note shown in the project details. */
  brief: string;
};

type RawConfig = {
  user: { name: string; greetingName: string };
  journal: {
    calendarFrom: string;
    calendarTo: string;
    leavePattern: string;
    /** Optional; public holidays. Defaults to DEFAULT_HOLIDAY_PATTERN. */
    holidayPattern?: string;
    placePattern: string;
  };
  projects: Project[];
};

/** Day-off kinds a journal day can have, from its labels. */
export type DayOff = "leave" | "holiday";

const DEFAULT_HOLIDAY_PATTERN = "holiday|libur|cuti bersama";

class WorkbenchConfig {
  readonly user: RawConfig["user"];
  readonly projects: readonly Project[];
  /** First and last month (YYYY-MM) shown in the Updates calendar strip. */
  readonly calendarRange: { from: string; to: string };
  private readonly leave: RegExp;
  private readonly holiday: RegExp;
  private readonly place: RegExp;

  constructor(data: RawConfig) {
    if (!data.projects?.length) throw new Error("config/workbench.json needs at least one project.");
    this.user = data.user;
    this.projects = data.projects;
    this.calendarRange = { from: data.journal.calendarFrom, to: data.journal.calendarTo };
    this.leave = new RegExp(data.journal.leavePattern, "i");
    this.holiday = new RegExp(data.journal.holidayPattern ?? DEFAULT_HOLIDAY_PATTERN, "i");
    this.place = new RegExp(data.journal.placePattern, "i");
  }

  get defaultProject() {
    return this.projects[0];
  }

  /** The project with this id, or the default project for an unknown id. */
  findProject(id: string | null | undefined) {
    return this.projects.find((p) => p.id === id) ?? this.defaultProject;
  }

  hasProject(id: string | null | undefined) {
    return this.projects.some((p) => p.id === id);
  }

  /** Journal labels: "Leave"/"Sick" days, public holidays, and work places ("Home", "Office"). */
  isLeave(label: string) {
    return this.leave.test(label);
  }
  isHoliday(label: string) {
    return this.holiday.test(label);
  }
  /** "holiday" or "leave" when a label marks the day off ("cuti bersama" counts as a holiday), else null. */
  dayOff(labels: readonly string[]): DayOff | null {
    if (labels.some((l) => this.isHoliday(l))) return "holiday";
    if (labels.some((l) => this.isLeave(l))) return "leave";
    return null;
  }
  isPlace(label: string) {
    return this.place.test(label);
  }

  /** Initials for the avatar: "Ada Lovelace" → "AL". */
  get initials() {
    return this.user.name
      .split(/\s+/)
      .map((w) => w[0])
      .join("")
      .slice(0, 2)
      .toUpperCase();
  }
}

export const config = new WorkbenchConfig(raw as RawConfig);
export const projects = config.projects;
