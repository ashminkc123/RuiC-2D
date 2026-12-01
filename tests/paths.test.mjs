// The desktop app keeps user data outside the program folder (lib/paths.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (env) =>
  JSON.parse(
    spawnSync(process.execPath, ["--input-type=module", "-e", `import * as p from ${JSON.stringify(path.join(ROOT, "lib/paths.mjs").replace(/\\/g, "/").replace(/^([A-Za-z]):/, "file:///$1:"))}; console.log(JSON.stringify(p))`], {
      env: { ...process.env, RUIC_HOME: "", RUIC_FFMPEG: "", ...env },
      encoding: "utf8",
    }).stdout,
  );

test("by default, data lives in the project folder and FFmpeg comes from PATH", () => {
  const p = read({});
  assert.equal(p.HOME, ROOT);
  assert.equal(p.PROJECTS, path.join(ROOT, "projects"));
  assert.equal(p.FFMPEG, "ffmpeg");
});

test("RUIC_HOME and RUIC_FFMPEG move data and FFmpeg (desktop app)", () => {
  const home = path.resolve("/tmp/koechara-data");
  const p = read({ RUIC_HOME: home, RUIC_FFMPEG: "/opt/ffmpeg/ffmpeg" });
  assert.equal(p.HOME, home);
  assert.equal(p.PROJECTS, path.join(home, "projects"));
  assert.equal(p.EXPORTS, path.join(home, "exports"));
  assert.equal(p.ROOT, ROOT, "program files stay where they are");
  assert.equal(p.FFMPEG, "/opt/ffmpeg/ffmpeg");
});
