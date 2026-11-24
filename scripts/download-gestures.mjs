#!/usr/bin/env node
// Downloads the MediaPipe hand-gesture model (about 8 MB) used by the optional
// "hand gestures" feature, so it runs fully offline afterwards. Run once:
//   npm run setup:gestures
// Model: Gesture Recognizer (float16), © The MediaPipe Authors, Apache License 2.0.
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const URL =
  "https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task";
const OUT = path.join(ROOT, "public", "mediapipe", "gesture_recognizer.task");
const LOG = path.join(ROOT, "public", "mediapipe", "GESTURES.md");

if (existsSync(OUT) && !process.argv.includes("--force")) {
  console.log("Gesture model already installed:", path.relative(ROOT, OUT));
  process.exit(0);
}
console.log("Downloading the MediaPipe gesture model…");
const r = await fetch(URL);
if (!r.ok) {
  console.error(`Download failed (HTTP ${r.status}). Check your internet connection and try again.`);
  process.exit(1);
}
const bytes = Buffer.from(await r.arrayBuffer());
if (bytes.length < 1_000_000) {
  console.error("The downloaded file is too small to be the model. Try again later.");
  process.exit(1);
}
await fs.writeFile(OUT, bytes);
const sha = createHash("sha256").update(bytes).digest("hex");
await fs.writeFile(
  LOG,
  `# MediaPipe Gesture Recognizer\n\n- Asset: \`gesture_recognizer.task\` (float16, model version 1), unmodified.\n- Source: ${URL}\n- SHA-256: \`${sha}\`\n- Downloaded: ${new Date().toISOString().slice(0, 10)} by \`npm run setup:gestures\`.\n- Copyright The MediaPipe Authors, Apache License 2.0 (see LICENSE in this folder).\n- Runs in the browser only; camera frames never leave the computer.\n`,
);
console.log(`Installed ${path.relative(ROOT, OUT)} (${(bytes.length / 1e6).toFixed(1)} MB, sha256 ${sha.slice(0, 12)}…)`);
