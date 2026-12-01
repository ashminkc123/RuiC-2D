// Standalone, shareable character page (exported by "Share as a web page").
// Works on any static host. In the editor it can be previewed at /share.html?project=<id>.
const q = new URLSearchParams(location.search);
const id = q.get("project");
const base = id ? "/projects/" + encodeURIComponent(id) + "/" : "./character/";
const $ = (s) => document.querySelector(s);
const canvas = $("#avatar"),
  status = $("#status");
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const EXPR = {
  smile: { eyeSmile: 0.8 },
  surprise: { eyeLOpen: 1.15, eyeROpen: 1.15, mouthOpen: 0.4, browY: 1 },
  wink: { eyeLOpen: 0 },
  shy: { eyeLOpen: 0.78, eyeROpen: 0.78, eyeSmile: 0.5, blush: 1, gazeX: 0.7, gazeY: 0.35, angleZ: 5 },
};
let avatar,
  workspace = {},
  expression = null,
  move = null,
  pointer = null,
  time = 0,
  last = performance.now(),
  analyser = null,
  audio = null;

try {
  status.textContent = "Loading…";
  workspace = await fetch(base + "workspace.json").then((r) => (r.ok ? r.json() : {}));
  const rig = await fetch(base + "rig.json").then((r) => {
    if (!r.ok) throw Error("Character files not found");
    return r.json();
  });
  const name = window.I18N?.tr(workspace.name || "") || workspace.name || "Character";
  $("#name").textContent = name;
  document.title = name + " · KoeChara";
  avatar = await MeshAvatar.createMeshAvatar(canvas, {
    rig,
    assetsBase: base + "built/",
    manual: true,
    padTop: rig.view.padTop,
    padSide: rig.view.padSide,
  });
  avatar.setAutoIdle(false);
  avatar.setAutoMotion(false);
  for (const reg of workspace.regions || []) {
    const m = workspace.motions?.[reg.id];
    if (m?.enabled) avatar.setPartMotion("detail_" + reg.id, m);
  }
  status.textContent = "";
  requestAnimationFrame(frame);
} catch (e) {
  status.textContent = e.message + " — open this page through a web server (see README.txt).";
}

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  time += dt;
  const phase = (time + 0.7) % 4.6,
    blink = phase < 0.2 ? 1 - Math.sin((phase / 0.2) * Math.PI) : 1;
  const p = {
    angleX: Math.sin(time * 0.65) * 4,
    angleY: Math.sin(time * 0.8) * 2,
    angleZ: Math.sin(time * 0.9) * 2.5,
    bodyAngleZ: Math.sin(time * 0.7) * 1.5,
    breath: (Math.sin(time * 1.5) + 1) * 0.42,
    eyeLOpen: blink,
    eyeROpen: blink,
    mouthOpen: 0,
    mouthForm: 0,
    gazeX: 0,
    gazeY: 0,
  };
  if (pointer) {
    p.gazeX = pointer.x;
    p.gazeY = -pointer.y;
    p.angleX += pointer.x * 8;
    p.angleY += -pointer.y * 5;
  }
  if (analyser) {
    const buf = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(buf);
    let s = 0;
    for (const v of buf) s += v * v;
    p.mouthOpen = clamp((Math.sqrt(s / buf.length) - 0.007) * 9, 0, 1);
    p.mouthForm = p.mouthOpen ? Math.sin(time * 6) * 0.5 : 0;
  } else if (move?.type === "say") p.mouthOpen = Math.max(0, Math.sin(time * 9)) * 0.7;
  if (expression) Object.assign(p, EXPR[expression], expression === "shy" ? { angleZ: p.angleZ + 5 } : {});
  if (move) {
    const u = (now - move.start) / 1000;
    if (u > 1.4) move = null;
    else if (move.type === "nod") p.angleY += Math.sin(u * 14) * 12 * Math.sin((u / 1.4) * Math.PI);
  }
  avatar.setParameters(p);
  avatar.advance(dt, 60);
  requestAnimationFrame(frame);
}

addEventListener("pointermove", (e) => {
  const r = canvas.getBoundingClientRect();
  pointer = {
    x: clamp((e.clientX - (r.left + r.width / 2)) / (r.width * 0.5), -1, 1),
    y: clamp((e.clientY - (r.top + r.height * 0.35)) / (r.height * 0.5), -1, 1),
  };
});
addEventListener("pointerleave", () => (pointer = null));

document.querySelectorAll("[data-expr]").forEach((b) =>
  b.addEventListener("click", () => {
    expression = expression === b.dataset.expr ? null : b.dataset.expr;
    document.querySelectorAll("[data-expr]").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.expr === expression)));
  }),
);
document.querySelector('[data-move="nod"]').addEventListener("click", () => (move = { type: "nod", start: performance.now() }));
$("#say").addEventListener("click", async () => {
  // Plays the character's voice clip if it has one, with volume-driven lip-sync.
  try {
    if (!audio) {
      const r = await fetch(base + "voice.wav", { method: "HEAD" });
      if (!r.ok) throw 0;
      audio = new Audio(base + "voice.wav");
      const ctx = new AudioContext();
      const src = ctx.createMediaElementSource(audio);
      analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      src.connect(analyser);
      analyser.connect(ctx.destination);
      audio.onended = () => (expression = null);
    }
    audio.currentTime = 0;
    expression = "smile";
    await audio.play();
  } catch {
    expression = "smile";
    move = { type: "say", start: performance.now() };
    setTimeout(() => (move = null), 1400);
  }
});
$("#bg").addEventListener("change", (e) => (document.body.className = e.target.value === "dark" ? "" : "bg-" + e.target.value));
