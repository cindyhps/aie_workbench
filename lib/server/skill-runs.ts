import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { config } from "../config";
import { isoDay } from "../shared/format";
import { weekKey, weekOf, type Run, type RunKind, type RunStatus } from "../shared/runs";
import { WorkbenchDatabase } from "./core/database";
import { HttpError } from "./core/http";
import { env } from "./env";
import { weeklyReports } from "./weekly";

type Job = { command: string; args: string[]; period: string; cwd: string; timeoutMs: number };

/** Exit code of scheduled-sync.sh when another sync holds the lock. */
const BUSY_EXIT = 75;
/** Characters of output kept for the summary. */
const OUTPUT_TAIL = 4000;
const MINUTE = 60_000;

/* Running children, kept on globalThis so a dev-server hot reload does not lose track of them. */
const running: Map<RunKind, ChildProcess> = ((
  globalThis as { __workbenchRuns?: Map<RunKind, ChildProcess> }
).__workbenchRuns ??= new Map());

/**
 * Starts the daily-update and weekly-report skills from the Updates page and remembers each run
 * (table `skill_runs`). One run of a kind at a time. The skills run unattended (`claude -p`, tools limited
 * to reading sources and writing local files), so they never post to Google Docs, email, or GitHub.
 */
export class SkillRunner {
  private static readonly DDL = `
    CREATE TABLE IF NOT EXISTS skill_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL,
      period TEXT NOT NULL,
      status TEXT NOT NULL,
      started_at TEXT NOT NULL,
      finished_at TEXT,
      summary TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS skill_runs_kind ON skill_runs(kind, id);`;

  constructor(
    private readonly syncScript = env.syncScript,
    private readonly weeklySkillDir = join(env.claudeDir, "skills", "weekly-report"),
    private readonly cacheDir = join(homedir(), ".cache", "daily-update"),
  ) {}

  private get db() {
    return WorkbenchDatabase.schema(SkillRunner.DDL);
  }

  /** The latest run of each kind (null when it never ran). */
  latest(): Record<RunKind, Run | null> {
    const pick = (kind: RunKind) => {
      const row = this.db.prepare("SELECT * FROM skill_runs WHERE kind = ? ORDER BY id DESC LIMIT 1").get(kind);
      return row ? this.settle(this.toRun(row)) : null;
    };
    return { sync: pick("sync"), daily: pick("daily"), weekly: pick("weekly") };
  }

  start(kind: RunKind): Run {
    if (running.has(kind)) throw new HttpError(409, "It is already running.");
    const job = this.job(kind);
    mkdirSync(job.cwd, { recursive: true });
    const startedAt = new Date().toISOString();
    const { lastInsertRowid } = this.db
      .prepare("INSERT INTO skill_runs (kind, period, status, started_at) VALUES (?, ?, 'running', ?)")
      .run(kind, job.period, startedAt);
    const id = Number(lastInsertRowid);

    let output = "";
    const keep = (chunk: Buffer) => (output = (output + chunk.toString("utf8")).slice(-OUTPUT_TAIL));
    const child = spawn(job.command, job.args, { cwd: job.cwd, stdio: ["ignore", "pipe", "pipe"] });
    running.set(kind, child);
    child.stdout?.on("data", keep);
    child.stderr?.on("data", keep);
    const timer = setTimeout(() => child.kill("SIGTERM"), job.timeoutMs);

    const finish = (status: RunStatus, fallback: string) => {
      clearTimeout(timer);
      running.delete(kind);
      this.db
        .prepare("UPDATE skill_runs SET status = ?, finished_at = ?, summary = ? WHERE id = ? AND status = 'running'")
        .run(status, new Date().toISOString(), SkillRunner.summary(output) || fallback, id);
    };
    child.on("error", (error) => finish("failed", `Could not start: ${error.message}`));
    child.on("close", (code, signal) => {
      if (code === 0) finish("done", "Finished.");
      else if (code === BUSY_EXIT) finish("busy", "Another sync is already running. Try again in a minute.");
      else finish("failed", signal ? `Stopped (${signal}), it took too long.` : `Failed with exit code ${code}.`);
    });

    return { id, kind, period: job.period, status: "running", startedAt, finishedAt: null, summary: "" };
  }

  private job(kind: RunKind): Job {
    const today = isoDay();
    if (kind !== "weekly")
      return {
        command: this.syncScript,
        args: [kind === "sync" ? "pull" : "today"],
        period: today,
        cwd: this.cacheDir,
        timeoutMs: 20 * MINUTE,
      };

    const week = weekOf(today);
    const file = weeklyReports.fileFor(week);
    mkdirSync(weeklyReports.dir, { recursive: true });
    const skill = this.weeklySkillDir;
    const prompt = [
      `Generate the weekly report with the weekly-report skill (read ${skill}/SKILL.md first). This is an unattended run started from Workbench: ask nothing.`,
      `The week is ${week.start} to ${week.end} (Sunday to Saturday, 7 days). Use exactly these dates instead of the skill's Monday rule.`,
      `Steps: 2 (journal: python3 -I ${skill}/scripts/collect_journal.py --start-date ${week.start} --end-date ${week.end}),`,
      `3 (PRs: bash ${skill}/scripts/collect_github_prs.sh ${config.defaultProject.repo.split("/")[0]} ${week.start}; keep only PRs up to ${week.end}),`,
      `4 (calendar: the Google Calendar list_events tool, or ${env.dataDir}/calendar/events.json if that fails), then 6 with the template ${skill}/assets/weekly_report_template.md.`,
      `Instead of asking in step 5, pre-fill Issues from the journal and mark them "(draft, please confirm)". Skip step 7 (leave the Technology section as "(please insert here)"), and skip steps 9 and 10: never write to Google Docs and never send email.`,
      `Save the report with the Write tool to ${file} (if it exists, Read it first, then overwrite it). Do not write anywhere else.`,
      `Run each of those two shell commands exactly as written, one per Bash call, with no cd, pipes, ";", "&&", redirection, or variables: anything else is refused. They print their output, so read it from there.`,
      `Finish with one line: the saved path and which days had no journal entry.`,
    ].join(" ");
    return {
      command: "claude",
      args: [
        "-p",
        prompt,
        "--model",
        "sonnet",
        "--permission-mode",
        "dontAsk",
        "--allowedTools",
        "Read",
        `Bash(python3 -I ${skill}/scripts/collect_journal.py *)`,
        `Bash(bash ${skill}/scripts/collect_github_prs.sh *)`,
        "mcp__claude_ai_Google_Calendar__list_events",
        `Edit(/${weeklyReports.dir}/**)`,
        "--output-format",
        "text",
      ],
      period: weekKey(week),
      /* Inside the daily-update cache, so Project history skips these sessions like the scheduled sync. */
      cwd: join(this.cacheDir, "weekly"),
      timeoutMs: 15 * MINUTE,
    };
  }

  /** A run still marked running after Workbench restarted, and past any timeout, did not finish. */
  private settle(run: Run): Run {
    if (run.status !== "running" || running.has(run.kind)) return run;
    if (Date.now() - Date.parse(run.startedAt) < 21 * MINUTE) return run;
    const finishedAt = new Date().toISOString();
    const summary = "Workbench restarted while it ran. Start it again.";
    this.db
      .prepare("UPDATE skill_runs SET status = 'failed', finished_at = ?, summary = ? WHERE id = ?")
      .run(finishedAt, summary, run.id);
    return { ...run, status: "failed", finishedAt, summary };
  }

  private toRun(row: Record<string, unknown>): Run {
    return {
      id: Number(row.id),
      kind: row.kind as RunKind,
      period: String(row.period),
      status: row.status as RunStatus,
      startedAt: String(row.started_at),
      finishedAt: row.finished_at ? String(row.finished_at) : null,
      summary: String(row.summary ?? ""),
    };
  }

  /** What the skill printed at the end (its reply), up to 1,500 characters. The UI shows the first line. */
  private static summary(output: string) {
    return output
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .join("\n")
      .slice(0, 1500);
  }
}

export const skillRunner = new SkillRunner();
