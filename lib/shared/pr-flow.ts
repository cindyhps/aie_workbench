/* "Explain flow": a step-by-step explainer of what a pull request changes, written by an unattended Claude Code
 * run, with an Excalidraw diagram whose numbered boxes match the steps. */

export type PrFlowStatus = "none" | "running" | "done" | "failed";

export type PrFlow = {
  status: PrFlowStatus;
  /** When the current run started (running only). */
  startedAt: string | null;
  /** When the saved result was written (done only). */
  finishedAt: string | null;
  /** The walkthrough in Markdown, when one was saved. */
  explanation: string;
  /** A PNG and an .excalidraw scene were saved. */
  image: boolean;
  scene: boolean;
  /** Why the last run failed (failed only). */
  error: string;
  /** The live Excalidraw canvas, where the latest diagram stays open for editing. */
  canvasUrl: string;
  /** Another PR's diagram being drawn right now, which blocks starting this one. */
  busyWith: string | null;
};

export type PrFlowFile = "png" | "excalidraw";

/** Whether a process step is new in the PR, changed by it, or unchanged code it passes through. */
export type StepKind = "new" | "changed" | "context";

/** One numbered step of the process walkthrough; its number matches a box on the diagram. */
export type FlowStep = {
  n: number;
  title: string;
  kind: StepKind;
  /** File and function, as written (may hold `code`). */
  where: string;
  what: string;
  why: string;
};

/** The walkthrough split for display: the step-by-step process, and every other "## " section in order. */
/** `intro` is any text in "## Process" before its first step. */
export type FlowExplainer = { intro: string; steps: FlowStep[]; sections: { head: string; body: string }[] };

const FIELD = /^\s*[-*]?\s*\*\*(where|what happens|what|why|status|kind)\s*:?\*\*\s*:?\s*(.*)$/i;

/**
 * Parses the walkthrough Markdown. The "## Process" section holds "### N. Title" steps with **Where:**,
 * **What happens:**, **Why:** and **Status:** (new / changed / context) lines; other sections stay as text.
 * Older walkthroughs without a Process section come back with no steps.
 */
export function parseExplainer(markdown: string): FlowExplainer {
  const sections: FlowExplainer["sections"] = [];
  const steps: FlowStep[] = [];
  let intro = "";
  for (const part of markdown.split(/^##\s+(?!#)/m).map((p) => p.trim())) {
    if (!part || part.startsWith("#")) continue;
    const [head, ...rest] = part.split("\n");
    const body = rest.join("\n").trim();
    if (!/^process\b/i.test(head.trim())) {
      sections.push({ head: head.trim(), body });
      continue;
    }
    const [lead, ...blocks] = body.split(/^###\s+/m);
    intro = lead.trim();
    for (const block of blocks) {
      const [title, ...lines] = block.split("\n");
      const m = /^(\d+)[.)]?\s*(.*)$/.exec(title.trim());
      const step: FlowStep = {
        n: m ? Number(m[1]) : steps.length + 1,
        title: (m ? m[2] : title).trim(),
        kind: "context",
        where: "",
        what: "",
        why: "",
      };
      let last: "where" | "what" | "why" | null = null;
      for (const line of lines) {
        const f = FIELD.exec(line);
        if (f) {
          const key = f[1].toLowerCase();
          if (key === "status" || key === "kind") {
            const v = f[2].toLowerCase();
            step.kind = v.includes("new") ? "new" : v.includes("chang") ? "changed" : "context";
            last = null;
          } else {
            last = key === "where" ? "where" : key === "why" ? "why" : "what";
            step[last] = f[2].trim();
          }
        } else if (line.trim() && last) step[last] += " " + line.trim();
      }
      steps.push(step);
    }
  }
  return { intro, steps, sections };
}
