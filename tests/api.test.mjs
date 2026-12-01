// End-to-end tests of the new server endpoints (AI host, exports) on a real server.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import net from "node:net";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let server, dataDir;

async function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
    s.on("error", reject);
  });
}

before(async () => {
  dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "ruic-api-"));
  const port = await freePort();
  const child = spawn(process.execPath, [path.join(ROOT, "server.mjs")], {
    cwd: ROOT,
    env: { ...process.env, YOUXING_PORT: String(port), RUIC_DATA_DIR: dataDir },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("server did not start: " + log)), 15000);
    child.stdout.on("data", (c) => {
      log += c;
      if (log.includes("RuiC-2D http://")) {
        clearTimeout(timer);
        resolve();
      }
    });
    child.stderr.on("data", (c) => (log += c));
  });
  server = { child, base: `http://127.0.0.1:${port}`, port };
});
after(async () => {
  server?.child.kill();
  await fs.rm(dataDir, { recursive: true, force: true });
});

const post = async (p, body, headers = {}) => {
  const r = await fetch(server.base + p, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
};

test("AI settings never include the API key in responses", async () => {
  const saved = await post("/api/ai/config", { chat: { provider: "openai", apiKey: "sk-secret-value-9876" } });
  assert.equal(saved.status, 200);
  const text = JSON.stringify(saved.body) + (await (await fetch(server.base + "/api/ai/config")).text());
  assert.ok(!text.includes("sk-secret-value"), "key leaked");
  assert.equal(saved.body.chat.keyHint, "•••• 9876");
  await post("/api/ai/config", { chat: { provider: "demo", apiKey: "-" } });
});

test("chat returns a reply and a playable WAV", async () => {
  const r = await post("/api/ai/chat", { message: "Hello!", personality: "idol" });
  assert.equal(r.status, 200);
  assert.ok(r.body.reply.length > 0);
  const audio = await fetch(server.base + r.body.audioUrl);
  assert.equal(audio.headers.get("content-type"), "audio/wav");
  assert.equal(Buffer.from(await audio.arrayBuffer()).toString("ascii", 0, 4), "RIFF");
});

test("other websites can't use the local AI host (origin check)", async () => {
  const r = await post("/api/ai/chat", { message: "hi" }, { Origin: "https://evil.example" });
  assert.equal(r.status, 403);
});

test("memory can be read and cleared", async () => {
  await post("/api/ai/chat", { message: "My name is Riko", personality: "idol", speak: false });
  const m = await (await fetch(server.base + "/api/ai/memory")).json();
  assert.ok(m.facts.some((f) => f.text.includes("Riko")));
  const cleared = await (await fetch(server.base + "/api/ai/memory", { method: "DELETE" })).json();
  assert.deepEqual(cleared.facts, []);
});

test("web page export is a zip without the original source image", async () => {
  const r = await post("/api/projects/da-fei-yu-1/export-web", {});
  assert.equal(r.status, 200);
  const file = path.join(ROOT, r.body.url);
  try {
    const bytes = await fs.readFile(file);
    assert.equal(bytes.toString("ascii", 0, 2), "PK");
    const list = spawnSync("python3", ["-c", "import sys,zipfile;print('\\n'.join(zipfile.ZipFile(sys.argv[1]).namelist()))", file], { encoding: "utf8" });
    if (list.status === 0) {
      const names = list.stdout.split(/\r?\n/); // Windows ends lines with \r\n
      assert.ok(names.includes("index.html"));
      assert.ok(names.includes("character/rig.json"));
      assert.ok(names.includes("vendor/mesh-avatar.js"));
      assert.ok(!names.some((n) => n.endsWith("source.png")), "original image must not be published");
    }
  } finally {
    await fs.rm(file, { force: true });
  }
});

test("recordings can be converted to MP4 on upload", { skip: spawnSync("ffmpeg", ["-version"]).status !== 0 && "FFmpeg not installed" }, async () => {
  const tmp = path.join(dataDir, "clip.webm");
  const made = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=blue:s=320x320:r=30:d=0.5", "-c:v", "libvpx-vp9", tmp]);
  if (made.status !== 0) return;
  const r = await fetch(server.base + "/api/projects/da-fei-yu-1/record?format=mp4&bg=dark", { method: "POST", body: await fs.readFile(tmp) });
  const body = await r.json();
  assert.equal(r.status, 200, JSON.stringify(body));
  assert.match(body.url, /\.mp4$/);
  const video = await fetch(server.base + body.url);
  assert.equal(video.headers.get("content-type"), "video/mp4");
  await fs.rm(path.join(ROOT, body.url), { force: true });
  await fs.rm(path.join(ROOT, body.webm), { force: true });
});

test("language files and the share page are served", async () => {
  for (const p of ["/i18n.js", "/i18n-en.js", "/share.html", "/host.js", "/visemes.js"]) {
    const r = await fetch(server.base + p);
    assert.equal(r.status, 200, p);
  }
});
