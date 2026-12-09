import { closeSync, openSync, readFileSync, readSync, statSync } from "node:fs";

const isMissing = (error: unknown) => (error as NodeJS.ErrnoException)?.code === "ENOENT";

/** File text (up to `limit` characters), or `fallback` when the file does not exist. Other errors throw. */
export function readTextOr<T>(file: string, fallback: T, limit = 64_000): string | T {
  try {
    return readFileSync(file, "utf8").slice(0, limit);
  } catch (error) {
    if (isMissing(error)) return fallback;
    throw error;
  }
}

/** Runs `read`, returning `fallback` when it fails because a file or folder does not exist. */
export function orIfMissing<T>(read: () => T, fallback: T): T {
  try {
    return read();
  } catch (error) {
    if (isMissing(error)) return fallback;
    throw error;
  }
}

/** Reads `length` bytes from the start (`from: "head"`) or the end (`"tail"`) of a file, as UTF-8. */
export function readSlice(file: string, length: number, from: "head" | "tail"): string {
  const size = statSync(file).size;
  const n = Math.min(size, length);
  const buf = Buffer.alloc(n);
  const fd = openSync(file, "r");
  try {
    readSync(fd, buf, 0, n, from === "head" ? 0 : size - n);
  } finally {
    closeSync(fd);
  }
  return buf.toString("utf8");
}
