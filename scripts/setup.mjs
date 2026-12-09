#!/usr/bin/env node
/* First-run setup, safe to run again: creates the git-ignored local files from their committed examples
 * when they do not exist yet. Runs automatically before `dev`, `build`, and `typecheck`. */
import { copyFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const files = [
  ["config/workbench.example.json", "config/workbench.json"],
  [".env.example", ".env.local"],
];

for (const [example, target] of files) {
  if (existsSync(join(root, target))) continue;
  copyFileSync(join(root, example), join(root, target));
  console.log(`setup: created ${target} from ${example}. Edit it to fit your setup.`);
}
