/* Daily focus shapes, shared by the Recent page and the SQLite store on the server. */

export type Source = "manual" | "yesterday" | "journal" | "kanban" | "pr";
/** Where a focus item came from, so it can be opened again: a PR, or a page. */
export type Link = { pr: number; project?: string } | { view: string };
export type Focus = { id: string; text: string; done: boolean; source: Source; link?: Link };
export type Day = { focus: Focus[]; dismissed: string[] };
