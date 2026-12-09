import { execFile } from "node:child_process";
import { homedir } from "node:os";

export type CommandResult = { code: number; out: string };

/** Exit code reported when the binary is not on PATH (same as a shell). */
export const NOT_FOUND = 127;

/**
 * Runs local CLIs (gh, claude, systemctl) without a shell, so arguments are never interpreted.
 * Workbench never stores credentials: each CLI uses its own sign-in.
 */
export class Command {
  constructor(
    private readonly binary: string,
    private readonly timeoutMs = 20_000,
    private readonly maxBuffer = 8 * 1024 * 1024,
  ) {}

  /** Runs and always resolves: `code` is the exit status, 127 when the binary is missing. */
  run(args: string[]): Promise<CommandResult> {
    return new Promise((resolve) => {
      execFile(
        this.binary,
        args,
        { cwd: homedir(), timeout: this.timeoutMs, maxBuffer: this.maxBuffer },
        (error, stdout, stderr) => {
          /* error.code is the exit status, or a string such as "ENOENT" when the binary is missing. */
          const raw = (error as { code?: unknown } | null)?.code;
          const code = !error ? 0 : raw === "ENOENT" ? NOT_FOUND : typeof raw === "number" ? raw : -1;
          resolve({ code, out: `${stdout}\n${stderr}` });
        },
      );
    });
  }

  /** Runs and returns stdout; rejects with the first line of stderr on failure. */
  output(args: string[]): Promise<string> {
    return new Promise((resolve, reject) => {
      execFile(
        this.binary,
        args,
        { cwd: homedir(), timeout: this.timeoutMs, maxBuffer: this.maxBuffer },
        (error, stdout, stderr) => {
          if (error) reject(new Error((stderr || error.message).trim().split("\n")[0] || `${this.binary} failed`));
          else resolve(stdout);
        },
      );
    });
  }
}
