#!/usr/bin/env node
// Runs every tests/*.test.mjs file with Node's built-in test runner.
// (A "tests/*.test.mjs" pattern in package.json works on macOS/Linux shells but
// not in the Windows command prompt, which doesn't expand the *.)
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const files = fs
  .readdirSync(path.join(ROOT, "tests"))
  .filter((f) => f.endsWith(".test.mjs"))
  .sort()
  .map((f) => path.join("tests", f));
const r = spawnSync(process.execPath, ["--test", ...process.argv.slice(2), ...files], { cwd: ROOT, stdio: "inherit" });
process.exit(r.status ?? 1);
