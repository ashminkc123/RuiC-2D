// Hand-gesture shortcuts (Live tab). With the camera on, showing a hand gesture
// triggers an expression and a move, e.g. thumbs up = smile + nod.
// Recognition runs locally with MediaPipe's Gesture Recognizer in a worker
// (public/mediapipe/gesture-worker.js). The model is downloaded once with
// `npm run setup:gestures`.

const I = globalThis.I18N || { t: (k) => k, add() {} };
I.add({
  "gest.title": { en: "Hand gestures", zh: "手势控制" },
  "gest.intro": {
    en: "Show a gesture to the camera to trigger an expression. Turn the camera on first.",
    zh: "对着摄像头做手势即可触发表情。请先开启摄像头。",
  },
  "gest.enable": { en: "Use hand gestures", zh: "启用手势" },
  "gest.missing": {
    en: "The gesture model isn't installed. Run “npm run setup:gestures” in the project folder, then reload.",
    zh: "尚未安装手势模型。请在项目目录运行“npm run setup:gestures”后刷新。",
  },
  "gest.needCamera": { en: "Turn on the camera above to use gestures.", zh: "请先在上方开启摄像头。" },
  "gest.loading": { en: "Loading gesture model…", zh: "正在加载手势模型…" },
  "gest.ready": { en: "Watching for gestures", zh: "正在识别手势" },
  "gest.error": { en: "Gesture model failed to load", zh: "手势模型加载失败" },
  "gest.seen": { en: "Saw: {g}", zh: "识别到：{g}" },
  "gest.Thumb_Up": { en: "👍 Thumbs up → smile + nod", zh: "👍 点赞 → 微笑 + 点头" },
  "gest.Victory": { en: "✌️ Peace sign → wink", zh: "✌️ 比耶 → 眨单眼" },
  "gest.Open_Palm": { en: "✋ Open palm (wave) → smile + sway", zh: "✋ 张开手掌（挥手）→ 微笑 + 摇摆" },
  "gest.ILoveYou": { en: "🤟 Love sign → shy", zh: "🤟 爱你手势 → 害羞" },
  "gest.Pointing_Up": { en: "☝️ Pointing up → surprised + tilt", zh: "☝️ 食指向上 → 惊讶 + 歪头" },
  "gest.Thumb_Down": { en: "👎 Thumbs down → sad", zh: "👎 踩 → 难过" },
  "gest.Closed_Fist": { en: "✊ Fist → angry + shake head", zh: "✊ 握拳 → 生气 + 摇头" },
});

// MediaPipe gesture name -> what the avatar does.
export const GESTURE_ACTIONS = {
  Thumb_Up: { expression: "smile", move: "nod" },
  Victory: { expression: "wink" },
  Open_Palm: { expression: "smile", move: "sway" },
  ILoveYou: { expression: "shy" },
  Pointing_Up: { expression: "surprise", move: "tilt" },
  Thumb_Down: { expression: "sad" },
  Closed_Fist: { expression: "angry", move: "shake" },
};

// Debounce: a gesture must be seen in `need` frames in a row with enough confidence,
// and the same gesture won't fire again within `cooldownMs`. Pure and unit-tested.
export function createGestureFilter({ need = 3, minScore = 0.6, cooldownMs = 1500 } = {}) {
  let streak = 0,
    current = null,
    lastFired = { name: null, at: -Infinity };
  return (name, score, now) => {
    if (!GESTURE_ACTIONS[name] || score < minScore) {
      streak = 0;
      current = null;
      return null;
    }
    streak = name === current ? streak + 1 : 1;
    current = name;
    if (streak < need) return null;
    if (lastFired.name === name && now - lastFired.at < cooldownMs) return null;
    lastFired = { name, at: now };
    return name;
  };
}

export function setupGestures(S) {
  let enabled = false,
    worker = null,
    busy = false,
    status = "off",
    lastSeen = "",
    timer = null,
    resetTimer = null,
    available = null;
  const filter = createGestureFilter();

  async function modelAvailable() {
    if (available !== null) return available;
    try {
      const r = await fetch("/mediapipe/gesture_recognizer.task", { method: "HEAD" });
      available = r.ok;
    } catch {
      available = false;
    }
    return available;
  }

  function render() {
    const el = document.querySelector("#gesture-section");
    if (!el) return;
    const t = (k, v) => I.t(k, v);
    const msg =
      available === false
        ? t("gest.missing")
        : !S.camWorkerActive && enabled
          ? t("gest.needCamera")
          : status === "loading"
            ? t("gest.loading")
            : status === "ready"
              ? t("gest.ready") + (lastSeen ? " · " + t("gest.seen", { g: lastSeen }) : "")
              : status === "error"
                ? t("gest.error")
                : "";
    el.innerHTML = `<h3>${t("gest.title")}</h3><p class="inspector-note">${t("gest.intro")}</p>
      <label class="field"><span>${t("gest.enable")}</span><input type="checkbox" id="gesture-toggle" ${enabled ? "checked" : ""} ${available === false ? "disabled" : ""}></label>
      <p class="inspector-note" id="gesture-status" role="status">${msg}</p>
      <ul class="gesture-list">${Object.keys(GESTURE_ACTIONS)
        .map((g) => `<li>${t("gest." + g)}</li>`)
        .join("")}</ul>`;
  }

  function start() {
    if (worker) return;
    status = "loading";
    worker = new Worker("/mediapipe/gesture-worker.js");
    worker.onmessage = ({ data }) => {
      if (data.type === "ready") {
        status = "ready";
        render();
      } else if (data.type === "error") {
        status = "error";
        stop();
        render();
      } else if (data.type === "result") {
        busy = false;
        const fired = filter(data.gesture, data.score, performance.now());
        if (fired) {
          const a = GESTURE_ACTIONS[fired];
          lastSeen = I.t("gest." + fired).split(" →")[0];
          if (a.expression) S.setExpression(a.expression);
          if (a.move) S.move(a.move);
          clearTimeout(resetTimer);
          resetTimer = setTimeout(() => S.setExpression("neutral"), 3000);
          const st = document.querySelector("#gesture-status");
          if (st) st.textContent = I.t("gest.ready") + " · " + I.t("gest.seen", { g: lastSeen });
        }
      }
    };
    worker.postMessage({ type: "init" });
    timer = setInterval(() => {
      const video = S.cameraVideo();
      if (!enabled || !S.camWorkerActive || busy || status !== "ready" || video.readyState < 2) return;
      busy = true;
      createImageBitmap(video)
        .then((frame) => worker?.postMessage({ type: "frame", frame, timestamp: performance.now() }, [frame]))
        .catch(() => (busy = false));
    }, 120);
    render();
  }

  function stop() {
    clearInterval(timer);
    worker?.terminate();
    worker = null;
    busy = false;
    if (status !== "error") status = "off";
  }

  document.querySelector("#inspector").addEventListener("change", async (e) => {
    if (e.target.id !== "gesture-toggle") return;
    enabled = e.target.checked;
    if (enabled && (await modelAvailable())) start();
    else stop();
    render();
  });
  // Re-draw the section whenever the Live panel is rendered.
  new MutationObserver(() => {
    const el = document.querySelector("#gesture-section");
    if (el && !el.childElementCount) {
      if (available === null) modelAvailable().then(render);
      render();
    }
  }).observe(document.querySelector("#inspector"), { childList: true });
}
