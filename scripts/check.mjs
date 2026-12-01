#!/usr/bin/env node
// Syntax-checks every JavaScript file the app runs (works the same on Windows and Linux).
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const files = [
  "server.mjs",
  "art-service.mjs",
  "validation.mjs",
  ...fs.readdirSync(path.join(ROOT, "lib")).filter((f) => f.endsWith(".mjs")).map((f) => "lib/" + f),
  ...fs.readdirSync(path.join(ROOT, "public")).filter((f) => f.endsWith(".js")).map((f) => "public/" + f),
  ...fs.readdirSync(path.join(ROOT, "scripts")).filter((f) => f.endsWith(".mjs")).map((f) => "scripts/" + f),
  ...fs.readdirSync(path.join(ROOT, "scripts", "desktop")).map((f) => "scripts/desktop/" + f),
  "desktop/main.cjs",
];
let failed = 0;
for (const f of files) {
  const r = spawnSync(process.execPath, ["--check", path.join(ROOT, f)], { encoding: "utf8" });
  if (r.status !== 0) {
    failed++;
    console.error(`✗ ${f}\n${r.stderr}`);
  }
}
console.log(`${files.length - failed}/${files.length} files OK`);
process.exit(failed ? 1 : 0);
