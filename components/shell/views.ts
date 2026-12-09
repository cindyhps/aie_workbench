import { BookOpen, Code2, LayoutDashboard, Plug, Terminal, type LucideIcon } from "lucide-react";

/* The top-level pages, in navigation order. To add a page: add it here, then render it in workbench.tsx. */

export const VIEWS = [
  { name: "Recent", icon: LayoutDashboard, intro: "" },
  {
    name: "Develop",
    icon: Code2,
    intro: "Your task board, pull request stacks, projects, and the work history behind each one.",
  },
  {
    name: "Skills",
    icon: Terminal,
    intro: "Your Claude Code skills in ~/.claude/skills, grouped by the skill-router map, with how often you use them.",
  },
  {
    name: "Updates",
    icon: BookOpen,
    intro: "Your daily journal, drafted from commits, PRs, and sessions by /daily-update.",
  },
  {
    name: "Connectors",
    icon: Plug,
    intro: "Your linked accounts. Connect each one with one click and see whether the connection stays up.",
  },
] as const satisfies readonly { name: string; icon: LucideIcon; intro: string }[];

export type View = (typeof VIEWS)[number]["name"];

/** Section ids on the Develop page, used as scroll targets from other pages. */
export type DevelopSection = "develop-board" | "develop-prs" | "develop-projects" | "develop-history";

/** URL hash for a view: "Develop" → "develop". */
export const viewSlug = (view: View) => view.toLowerCase().replace(/\s+/g, "-");

/** Hashes from earlier versions, so old bookmarks still open the right page. */
const LEGACY_HASHES: Record<string, View> = {
  kanban: "Develop",
  "work-log": "Develop",
  projects: "Develop",
  "pull-requests": "Develop",
  today: "Recent",
};

export function viewFromHash(hash: string): View | undefined {
  return VIEWS.find(({ name }) => viewSlug(name) === hash)?.name ?? LEGACY_HASHES[hash];
}

export function isView(name: string): name is View {
  return VIEWS.some((v) => v.name === name);
}
