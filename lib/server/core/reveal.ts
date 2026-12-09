import { dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { Command } from "./command";

/**
 * Opens the system file manager with `file` selected. Linux: the freedesktop FileManager1 D-Bus call
 * (Nautilus, Dolphin, Nemo…), falling back to opening the folder with xdg-open. macOS: `open -R`.
 * Callers pass paths they built themselves, never a path from the request.
 */
export async function revealInFileManager(file: string): Promise<boolean> {
  if (process.platform === "darwin") return (await new Command("open", 10_000).run(["-R", file])).code === 0;
  const shown = await new Command("gdbus", 10_000).run([
    "call",
    "--session",
    "--dest",
    "org.freedesktop.FileManager1",
    "--object-path",
    "/org/freedesktop/FileManager1",
    "--method",
    "org.freedesktop.FileManager1.ShowItems",
    `['${pathToFileURL(file).href.replace(/'/g, "%27")}']`,
    "",
  ]);
  if (shown.code === 0) return true;
  return (await new Command("xdg-open", 10_000).run([dirname(file)])).code === 0;
}
