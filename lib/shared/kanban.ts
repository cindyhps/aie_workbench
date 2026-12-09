/* Kanban data shapes, shared by the board in the browser and the SQLite store on the server. */

export type Priority = "low" | "medium" | "high";
export const PRIORITIES: Priority[] = ["low", "medium", "high"];

export type PrRef = { repo: string; number: number; url: string };

/**
 * A card. `pr` links it to one pull request (set in the form, or by the GitHub sync); `auto: "pr"` marks a
 * card the sync created. `link` is any other URL. `linkAuto`: the link was matched from the journal's
 * documents (`linkTitle` is the document name); `linkOff`: the user cleared such a link, so it stays off.
 */
export type Task = {
  id: string;
  title: string;
  priority: Priority;
  project: string;
  due?: string;
  auto?: "pr";
  pr?: PrRef;
  link?: string;
  linkTitle?: string;
  linkAuto?: boolean;
  linkOff?: boolean;
};
/** `dismissed` lists PR keys whose synced card the user deleted, so the sync does not add it back. */
export type Board = { order: string[]; cols: Record<string, Task[]>; dismissed?: string[] };

export const COLUMN_TITLES: Record<string, string> = {
  backlog: "Backlog",
  inProgress: "In progress",
  inReview: "In review",
  done: "Done",
};
