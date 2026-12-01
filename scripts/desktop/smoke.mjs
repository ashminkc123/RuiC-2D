#!/usr/bin/env node
// Start-up test for the desktop app: launches Electron without showing windows,
// waits for the editor to load the sample character, then quits.
// Uses a temporary data folder so it never touches real projects.
// Usage: npm run desktop:smoke  [-- path/to/KoeChara.exe]   (Linux CI: wrap with xvfb-run)
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(import.meta.url);
const exe = process.argv[2] || require("electron");
const args = process.argv[2] ? [] : [ROOT];
if (process.platform === "linux") args.push("--no-sandbox");
const home = fs.mkdtempSync(path.join(os.tmpdir(), "koechara-smoke-"));
const child = spawn(exe, args, {
  env: {
    ...process.env,
    KOECHARA_SMOKE: "1",
    RUIC_HOME: home,
    YOUXING_PORT: "8899",
    // CI machines have no graphics card.
    ...(process.env.CI || process.platform === "linux" ? { KOECHARA_SOFTWARE_GL: "1" } : {}),
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let out = "";
child.stdout.on("data", (d) => (out += d));
child.stderr.on("data", (d) => (out += d));
const timer = setTimeout(() => {
  child.kill();
  console.error("Smoke test timed out.\n" + out.slice(-2000));
  process.exit(1);
}, 120000);
child.on("exit", (code) => {
  clearTimeout(timer);
  const line = out.split("\n").find((l) => l.startsWith("SMOKE "));
  console.log(line || out.slice(-2000));
  const copied = fs.existsSync(path.join(home, "projects", "da-fei-yu-1", "workspace.json"));
  console.log("Sample characters copied to the data folder:", copied);
  const ok = code === 0 && line?.startsWith("SMOKE OK") && copied;
  // On failure, show the app's own server log, which includes Python and FFmpeg errors.
  const log = path.join(home, "logs", "server.log");
  if (!ok && fs.existsSync(log)) console.log("--- server.log ---\n" + fs.readFileSync(log, "utf8").slice(-4000));
  fs.rmSync(home, { recursive: true, force: true });
  process.exit(ok ? 0 : 1);
});
