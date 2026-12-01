#!/usr/bin/env node
// Prepares everything the desktop installer bundles, so users don't need to install
// Python or FFmpeg themselves:
//   desktop/build/python  - a standalone Python 3.12 with Pillow, NumPy and OpenCV
//   desktop/build/ffmpeg  - FFmpeg (from the ffmpeg-static package) and its licence
//
// Needs `uv` (https://docs.astral.sh/uv/) to download a relocatable Python build.
// Install it with:  pip install uv   (or: winget install astral-sh.uv)
// Run:  npm run desktop:bundle   (npm run dist:win runs it automatically)
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const BUILD = path.join(ROOT, "desktop", "build");
const WIN = process.platform === "win32";
const require = createRequire(import.meta.url);

function run(cmd, args, opts = {}) {
  console.log(`> ${cmd} ${args.join(" ")}`);
  const r = spawnSync(cmd, args, { stdio: "inherit", cwd: ROOT, ...opts });
  if (r.error) throw r.error;
  if (r.status !== 0) throw Error(`${cmd} exited with ${r.status}`);
}

// ---------- FFmpeg ----------
function bundleFfmpeg() {
  const src = require("ffmpeg-static");
  if (!src || !fs.existsSync(src)) throw Error("ffmpeg-static has no binary. Run npm install first.");
  const dir = path.join(BUILD, "ffmpeg");
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(src, path.join(dir, WIN ? "ffmpeg.exe" : "ffmpeg"));
  if (!WIN) fs.chmodSync(path.join(dir, "ffmpeg"), 0o755);
  const pkg = path.dirname(src);
  for (const f of ["ffmpeg.LICENSE", "ffmpeg.README", "LICENSE"])
    if (fs.existsSync(path.join(pkg, f))) fs.copyFileSync(path.join(pkg, f), path.join(dir, f));
  console.log("FFmpeg bundled:", path.relative(ROOT, dir));
}

// ---------- Python ----------
const pyExe = (dir) => path.join(dir, WIN ? "python.exe" : path.join("bin", "python3"));

function pythonReady(dir) {
  if (!fs.existsSync(pyExe(dir))) return false;
  const r = spawnSync(pyExe(dir), ["-c", "import PIL, numpy, cv2"], { stdio: "ignore" });
  return r.status === 0;
}

function bundlePython() {
  const dest = path.join(BUILD, "python");
  if (pythonReady(dest) && !process.argv.includes("--force")) {
    console.log("Python already bundled:", path.relative(ROOT, dest));
    return;
  }
  const uv = spawnSync("uv", ["--version"], { encoding: "utf8" });
  if (uv.status !== 0)
    throw Error("uv is not installed. Install it with `pip install uv` (or `winget install astral-sh.uv`) and run this again.");
  const tmp = path.join(BUILD, "_python-download");
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.rmSync(dest, { recursive: true, force: true });
  run("uv", ["python", "install", "3.12", "--install-dir", tmp]);
  // uv makes a versioned folder (e.g. cpython-3.12.13-windows-x86_64-none) plus a link
  // without the patch number; take the real, versioned folder.
  const real = fs
    .readdirSync(tmp)
    .filter((n) => /^cpython-3\.12\.\d+/.test(n))
    .map((n) => path.join(tmp, n))
    .find((p) => !fs.lstatSync(p).isSymbolicLink() && fs.existsSync(pyExe(p)));
  if (!real) throw Error("Could not find the downloaded Python in " + tmp);
  fs.renameSync(real, dest);
  fs.rmSync(tmp, { recursive: true, force: true });
  run("uv", ["pip", "install", "--python", pyExe(dest), "--break-system-packages", "-r", path.join(ROOT, "requirements.txt")]);
  // Remove the "externally managed" marker so the bundled Python behaves normally.
  for (const f of walk(dest)) if (path.basename(f) === "EXTERNALLY-MANAGED") fs.rmSync(f);
  // Trim files the app never uses (tests, caches) to keep the installer smaller.
  const lib = WIN ? path.join(dest, "Lib") : path.join(dest, "lib", "python3.12");
  for (const sub of ["test", "idlelib", "tkinter", "turtledemo", "ensurepip"]) fs.rmSync(path.join(lib, sub), { recursive: true, force: true });
  for (const f of walk(dest)) if (path.basename(f) === "__pycache__") fs.rmSync(f, { recursive: true, force: true });
  if (!pythonReady(dest)) throw Error("The bundled Python can't import Pillow, NumPy and OpenCV.");
  console.log("Python bundled:", path.relative(ROOT, dest));
}

function walk(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    out.push(p);
    if (e.isDirectory() && !e.isSymbolicLink()) out.push(...walk(p));
  }
  return out;
}

fs.mkdirSync(BUILD, { recursive: true });
bundleFfmpeg();
if (process.argv.includes("--no-python")) console.log("Skipping Python (--no-python): the app will use the computer's Python.");
else bundlePython();
