// Guided first-run tour. Highlights one part of the editor at a time with a short
// explanation. Shown automatically the first time the editor opens, and again from
// Help → "Take the tour". Keyboard: Enter/→ next, ← back, Esc to close.

const I = globalThis.I18N || { t: (k) => k, add() {} };
I.add({
  "tour.start": { en: "Take the tour", zh: "新手引导" },
  "tour.next": { en: "Next", zh: "下一步" },
  "tour.back": { en: "Back", zh: "上一步" },
  "tour.done": { en: "Let's go!", zh: "开始吧！" },
  "tour.skip": { en: "Skip tour", zh: "跳过" },
  "tour.step": { en: "Step {n} of {total}", zh: "第 {n} / {total} 步" },
  "tour.1.t": { en: "Welcome to KoeChara!", zh: "欢迎使用 KoeChara！" },
  "tour.1.b": {
    en: "Turn one anime illustration into a character that blinks, talks and streams. This quick tour shows you around. You can switch the language here at any time.",
    zh: "把一张动漫立绘变成会眨眼、会说话、能直播的角色。这个简短引导带你熟悉界面，语言可以随时在这里切换。",
  },
  "tour.2.t": { en: "Parts", zh: "部件" },
  "tour.2.b": { en: "Every movable part of your character is listed here: head, eyes, mouth, hair strands and more. Click one to adjust it.", zh: "角色所有可动部件都在这里：头部、眼睛、嘴巴、发丝等。点击即可调整。" },
  "tour.3.t": { en: "Canvas", zh: "画布" },
  "tour.3.b": { en: "Your character. Scroll to zoom and hold Space while dragging to pan.", zh: "你的角色。滚轮缩放，按住空格拖动平移。" },
  "tour.4.t": { en: "Try some moves", zh: "试试动作" },
  "tour.4.b": { en: "Preview head turns, blinking, talking and more with one click.", zh: "一键预览转头、眨眼、说话等动作。" },
  "tour.5.t": { en: "Make it talk", zh: "让它说话" },
  "tour.5.b": { en: "Voice / lip-sync: import a voice clip and the mouth follows the vowels it hears.", zh: "配音 / 口型：导入配音，嘴型会跟着元音变化。" },
  "tour.6.t": { en: "Chat with an AI host", zh: "和 AI 主持聊天" },
  "tour.6.b": { en: "Your character can answer questions out loud, change expression to match its mood, recommend anime and even answer Twitch chat.", zh: "角色可以开口回答问题、根据心情变表情、推荐番剧，还能回答 Twitch 弹幕。" },
  "tour.7.t": { en: "Go live", zh: "开始直播" },
  "tour.7.b": { en: "Drive the character with your microphone, camera or hand gestures, and add it to OBS as a browser source. Press ? for keyboard shortcuts.", zh: "用麦克风、摄像头或手势驱动角色，并作为浏览器来源加入 OBS。按 ? 查看快捷键。" },
  "tour.8.t": { en: "Export", zh: "导出" },
  "tour.8.b": { en: "Save a character package, a transparent PNG, or a video as WebM, MP4 or GIF for social media.", zh: "导出角色包、透明 PNG，或 WebM / MP4 / GIF 视频发到社交媒体。" },
});

export const STEPS = [
  { target: ".lang-switch", key: 1 },
  { target: ".sidebar", key: 2 },
  { target: "#stage", key: 3 },
  { target: ".quick-presets", key: 4 },
  { target: '.preview-mode-tabs [data-mode="voice"]', key: 5 },
  { target: '.preview-mode-tabs [data-mode="host"]', key: 6 },
  { target: '.top-actions [data-mode="live"]', key: 7 },
  { target: "#export", key: 8 },
];

export function setupTour(S) {
  let index = 0,
    layer = null,
    lastFocus = null;
  const t = (k, v) => I.t(k, v);

  function close(done = true) {
    layer?.remove();
    layer = null;
    window.removeEventListener("resize", place);
    if (done)
      try {
        localStorage.setItem("ruic-tour-done", "1");
      } catch {}
    lastFocus?.focus?.();
  }

  function place() {
    if (!layer) return;
    const step = STEPS[index];
    const el = document.querySelector(step.target);
    const spot = layer.querySelector(".tour-spot"),
      card = layer.querySelector(".tour-card");
    const r = el?.getBoundingClientRect();
    if (!r || !r.width) {
      spot.style.cssText = "left:50%;top:50%;width:0;height:0";
      card.style.cssText = "left:50%;top:50%;transform:translate(-50%,-50%)";
      return;
    }
    const pad = 6;
    spot.style.cssText = `left:${r.left - pad}px;top:${r.top - pad}px;width:${r.width + pad * 2}px;height:${r.height + pad * 2}px`;
    const cw = Math.min(340, innerWidth - 24),
      below = r.bottom + 14 + 190 < innerHeight;
    const left = Math.max(12, Math.min(innerWidth - cw - 12, r.left + r.width / 2 - cw / 2));
    const top = below ? r.bottom + 14 : Math.max(12, r.top - 14 - card.offsetHeight);
    card.style.cssText = `left:${left}px;top:${top}px;width:${cw}px`;
  }

  function show(i) {
    index = Math.max(0, Math.min(STEPS.length - 1, i));
    const step = STEPS[index];
    const last = index === STEPS.length - 1;
    layer.querySelector(".tour-card").innerHTML = `
      <small>${t("tour.step", { n: index + 1, total: STEPS.length })}</small>
      <h2 id="tour-title">${t(`tour.${step.key}.t`)}</h2>
      <p id="tour-body">${t(`tour.${step.key}.b`)}</p>
      <div class="tour-actions">
        <button class="text-btn" data-tour="skip">${t("tour.skip")}</button>
        <span></span>
        ${index ? `<button class="secondary" data-tour="back">${t("tour.back")}</button>` : ""}
        <button class="primary" data-tour="next">${last ? t("tour.done") : t("tour.next")}</button>
      </div>`;
    place();
    requestAnimationFrame(place);
    layer.querySelector('[data-tour="next"]').focus();
  }

  function start() {
    if (layer) return;
    document.querySelector("dialog[open]")?.close();
    lastFocus = document.activeElement;
    layer = document.createElement("div");
    layer.className = "tour-layer";
    layer.setAttribute("data-i18n-skip", "");
    layer.innerHTML = `<div class="tour-spot"></div><div class="tour-card" role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-body"></div>`;
    document.body.append(layer);
    layer.addEventListener("click", (e) => {
      const a = e.target.closest("[data-tour]")?.dataset.tour;
      if (a === "next") index === STEPS.length - 1 ? close() : show(index + 1);
      if (a === "back") show(index - 1);
      if (a === "skip") close();
    });
    layer.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Escape") close();
      if (e.key === "ArrowRight") show(index + 1);
      if (e.key === "ArrowLeft") show(index - 1);
      if (e.key === "Tab") {
        // Keep keyboard focus inside the tour card.
        const items = [...layer.querySelectorAll("button")];
        const i = items.indexOf(document.activeElement);
        e.preventDefault();
        items[(i + (e.shiftKey ? -1 : 1) + items.length) % items.length].focus();
      }
    });
    window.addEventListener("resize", place);
    show(0);
  }

  // "Take the tour" button in the Help dialog.
  const help = document.querySelector("#help-dialog .help-content");
  if (help) {
    const b = document.createElement("button");
    b.className = "primary";
    b.style.marginTop = "14px";
    b.textContent = t("tour.start");
    b.setAttribute("data-i18n-skip", "");
    b.addEventListener("click", start);
    help.append(b);
  }
  S.startTour = start;
  // First visit to the editor (not the home page, and not in automated tests).
  let seen = false;
  try {
    seen = localStorage.getItem("ruic-tour-done") === "1";
  } catch {}
  const editorVisible = () => document.querySelector("#home")?.hidden !== false;
  if (!seen && !navigator.webdriver && new URLSearchParams(location.search).get("tour") !== "0")
    setTimeout(() => editorVisible() && S.state.project && start(), 1500);
}
