import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { OTHER, type Project } from "../config";
import { escapeRegex } from "../shared/markdown";
import { HttpError } from "./core/http";

/** What the "Add project" form sends. Keywords are comma-separated words, turned into the config's regexes. */
export type NewProject = {
  name: string;
  short: string;
  repo: string;
  /** Words in a PR's title or branch that pick this project's PRs; empty when the whole repository is the project. */
  prKeywords: string;
  /** Words that tie Claude Code sessions and journal lines to the project. */
  historyKeywords: string;
  description: string;
  brief: string;
};

const RESERVED = new Set(["all", OTHER.id]);

/** "billing, credit note" → "billing|credit[- ]note": case-insensitive alternatives, spaces match "-" too. */
const keywordsRegex = (text: string) =>
  text
    .split(",")
    .map((w) => w.trim())
    .filter(Boolean)
    .map((w) => escapeRegex(w).replace(/\s+/g, "[- ]"))
    .join("|");

/**
 * Adds projects to config/workbench.json, the file every page reads its projects from. The file is imported
 * when the app is built, so `npm run dev` picks the change up at once and a production build needs a rebuild.
 */
export class ProjectConfigWriter {
  constructor(private readonly file = join(process.cwd(), "config", "workbench.json")) {}

  add(input: Partial<NewProject>): Project {
    const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
    const name = text(input.name, 60);
    const short = text(input.short, 20);
    const repo = text(input.repo, 100);
    const description = text(input.description, 400);
    const brief = text(input.brief, 300);
    const match = keywordsRegex(text(input.prKeywords, 200));
    const history = keywordsRegex(text(input.historyKeywords, 300) || short);
    const id = short
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

    if (!name || !short || !description) throw new HttpError(400, "Name, short label, and description are required.");
    if (!id || RESERVED.has(id)) throw new HttpError(400, `Pick another short label: "${short}" is reserved.`);
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new HttpError(400, "Repository must look like owner/name.");
    if (!history) throw new HttpError(400, "Add at least one history keyword.");

    const raw = readFileSync(this.file, "utf8");
    const data = JSON.parse(raw) as { projects: Project[] };
    if (data.projects.some((p) => p.id === id || p.name.toLowerCase() === name.toLowerCase()))
      throw new HttpError(409, `A project called ${short} already exists.`);
    if (!match && data.projects.some((p) => p.repo.toLowerCase() === repo.toLowerCase()))
      throw new HttpError(
        400,
        `${repo} is shared with another project. Add PR keywords so this project shows only its own PRs.`,
      );

    const project: Project = { id, name, short, repo, ...(match ? { match } : {}), history, description, brief };
    data.projects.push(project);
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n");
    renameSync(tmp, this.file);
    return project;
  }
}

export const projectConfig = new ProjectConfigWriter();
