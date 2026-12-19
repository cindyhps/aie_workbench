import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { projects } from "../config";
import type { PrFlow, PrFlowFile } from "../shared/pr-flow";
import { HttpError } from "./core/http";
import { env } from "./env";

const MINUTE = 60_000;
const TIMEOUT = 15 * MINUTE;
const OUTPUT_TAIL = 2000;

type Active = { key: string; startedAt: string; child: ChildProcess };

/* The run in progress, kept on globalThis so a dev-server hot reload does not lose track of it. One at a time:
 * every run draws on the same Excalidraw canvas. */
const state = ((globalThis as { __workbenchFlow?: { active: Active | null } }).__workbenchFlow ??= { active: null });

/**
 * "Explain flow" for one pull request. Starts `claude -p` in the background with only these tools: `gh pr view`
 * and `gh pr diff` (read-only), the Excalidraw MCP server, and writes inside the flow folder. The run reads the PR,
 * draws its steps on the canvas, and saves `<owner>__<repo>__<n>.png`, `.excalidraw`, and `.md` (the step-by-step
 * explainer that `parseExplainer` in lib/shared/pr-flow.ts reads).
 * The saved files are the result; a failed run leaves `.error.txt` instead.
 */
export class PrFlowRunner {
  constructor(
    private readonly dir = env.flowDir,
    /* Inside the daily-update cache, so Project history skips these sessions like the other unattended runs. */
    private readonly cwd = join(homedir(), ".cache", "daily-update", "pr-flows"),
  ) {}

  /** The PR must belong to a configured project, so the tool only ever reads repositories you work on. */
  private check(repo: string, number: number) {
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !projects.some((p) => p.repo.toLowerCase() === repo.toLowerCase()))
      throw new HttpError(400, "Unknown repository.");
    if (!Number.isInteger(number) || number <= 0) throw new HttpError(400, "Unknown pull request.");
    return { key: `${repo}#${number}`, base: join(this.dir, `${repo.replace("/", "__")}__${number}`) };
  }

  get(repo: string, number: number): PrFlow {
    const { key, base } = this.check(repo, number);
    const active = state.active;
    const flow: PrFlow = {
      status: "none",
      startedAt: null,
      finishedAt: null,
      explanation: "",
      image: existsSync(`${base}.png`),
      scene: existsSync(`${base}.excalidraw`),
      error: "",
      canvasUrl: env.excalidrawUrl,
      busyWith: active && active.key !== key ? active.key : null,
    };
    if (active?.key === key) return { ...flow, status: "running", startedAt: active.startedAt };
    const md = `${base}.md`;
    const hasMd = existsSync(md);
    if (hasMd || flow.image)
      return {
        ...flow,
        status: "done",
        finishedAt: statSync(hasMd ? md : `${base}.png`).mtime.toISOString(),
        explanation: hasMd ? readFileSync(md, "utf8") : "",
      };
    if (existsSync(`${base}.error.txt`))
      return { ...flow, status: "failed", error: readFileSync(`${base}.error.txt`, "utf8").trim() };
    return flow;
  }

  start(repo: string, number: number): PrFlow {
    const { key, base } = this.check(repo, number);
    if (state.active)
      throw new HttpError(409, `The diagram for ${state.active.key} is still being drawn. Try again when it finishes.`);
    mkdirSync(this.dir, { recursive: true });
    mkdirSync(this.cwd, { recursive: true });
    rmSync(`${base}.error.txt`, { force: true });

    let output = "";
    const keep = (chunk: Buffer) => (output = (output + chunk.toString("utf8")).slice(-OUTPUT_TAIL));
    const child = spawn("claude", this.args(repo, number, base), {
      cwd: this.cwd,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const startedAt = new Date().toISOString();
    state.active = { key, startedAt, child };
    child.stdout?.on("data", keep);
    child.stderr?.on("data", keep);
    const timer = setTimeout(() => child.kill("SIGTERM"), TIMEOUT);

    const fail = (message: string) => writeFileSync(`${base}.error.txt`, message.slice(0, 1500));
    const finish = (error: string | null) => {
      clearTimeout(timer);
      if (state.active?.child === child) state.active = null;
      if (error) fail(error);
      else if (!existsSync(`${base}.md`) && !existsSync(`${base}.png`))
        fail(output.trim() || "The run finished without saving a diagram.");
    };
    child.on("error", (error) => finish(`Could not start claude: ${error.message}`));
    child.on("close", (code, signal) =>
      finish(
        code === 0
          ? null
          : signal
            ? `Stopped (${signal}), it took longer than ${TIMEOUT / MINUTE} minutes.`
            : output.trim() || `Failed with exit code ${code}.`,
      ),
    );
    return this.get(repo, number);
  }

  /** A saved PNG or .excalidraw scene, or null when there is none. */
  file(repo: string, number: number, type: PrFlowFile): Buffer | null {
    const { base } = this.check(repo, number);
    const path = `${base}.${type}`;
    return existsSync(path) ? readFileSync(path) : null;
  }

  private args(repo: string, number: number, base: string) {
    const prompt = [
      `Explain pull request ${repo}#${number} to a reviewer who did not write it: a step-by-step process explainer with a matching flow diagram.`,
      `This is an unattended run started from Workbench: ask nothing, and never comment on, review, or change anything on GitHub.`,
      `1. Read the PR with exactly these two commands, one per Bash call: gh pr view ${number} --repo ${repo} --json title,body,author,baseRefName,headRefName,files and gh pr diff ${number} --repo ${repo}`,
      `2. Work out the process the change adds or changes, as 4 to 10 numbered steps in the order they run: where it starts (API route, job, event, CLI, UI action), each module or function it passes through, decisions, data stores, external services, and what comes out. Mark each step new (added by the PR), changed (modified by it) or context (unchanged code it passes through).`,
      `3. Draw it with the excalidraw MCP tools. Call clear_canvas first, then batch_create_elements (do not use create_from_mermaid). Put a title text "PR #${number}: <the PR title, shortened>" at the top. One box per step, its label starting with the step number ("1 · Webhook received"), laid out left to right or top to bottom, at most 14 boxes, with labelled arrows bound to the boxes; decisions may branch.`,
      `Fill new steps light green (#b2f2bb), changed steps light yellow (#ffec99), and context light grey (#e9ecef), and add a small legend. Check your work with get_canvas_screenshot and fix overlapping or cut-off labels.`,
      `4. Save with export_scene filePath ${base}.excalidraw and export_to_image format png filePath ${base}.png.`,
      `5. Write ${base}.md with the Write tool, in plain English for someone new to the code, 350 to 700 words, with exactly these sections in this order:`,
      `"## In one sentence" (what the PR does for its users).`,
      `"## Before and after" (two bullets: "**Before:** …" and "**After:** …", the behaviour, not the code).`,
      `"## Process": one "### N. <short step title>" per diagram box, same numbers and order, each followed by exactly these four lines: "**Where:** \`path/to/file.py\` · \`function_name()\`", "**What happens:** <one or two sentences: input, what this step does with it, output>", "**Why:** <why this step exists or why the PR changed it>", "**Status:** new | changed | context".`,
      `"## What changed" (bullets naming each file and its change in a few words).`,
      `"## Worth checking" (bullets: risks, edge cases, or questions for the review, each tied to a step number when it applies).`,
      `Do not write anywhere else. Finish with one line listing the saved files.`,
    ].join(" ");
    return [
      "-p",
      prompt,
      "--model",
      "sonnet",
      "--permission-mode",
      "dontAsk",
      "--allowedTools",
      `Bash(gh pr view ${number} --repo ${repo} *)`,
      `Bash(gh pr diff ${number} --repo ${repo})`,
      "mcp__excalidraw",
      `Edit(/${this.dir}/**)`,
      "--output-format",
      "text",
    ];
  }
}

export const prFlows = new PrFlowRunner();
