// Keyboard shortcuts for streaming: trigger expressions and moves without the mouse.
// They work while the editor window has focus; the OBS output follows the editor.
// Press ? (or H) to see the list.

const I = globalThis.I18N || { t: (k) => k, add() {} };
I.add({
  "keys.title": { en: "Keyboard shortcuts", zh: "快捷键" },
  "keys.hint": { en: "Tip: keys 1–9 switch expressions; press ? for all shortcuts.", zh: "提示：数字键 1–9 切换表情；按 ? 查看全部快捷键。" },
  "keys.expressions": { en: "Expressions", zh: "表情" },
  "keys.moves": { en: "Moves", zh: "动作" },
  "keys.other": { en: "Other", zh: "其他" },
  "keys.reset": { en: "Back to neutral", zh: "恢复自然" },
  "keys.help": { en: "Show this list", zh: "显示此列表" },
  "keys.play": { en: "Play / pause", zh: "播放 / 暂停" },
  "keys.save": { en: "Save", zh: "保存" },
  "keys.undo": { en: "Undo", zh: "撤销" },
  "keys.close": { en: "Close", zh: "关闭" },
  "move.nod": { en: "Nod", zh: "点头" },
  "move.shake": { en: "Shake head", zh: "摇头" },
  "move.tilt": { en: "Tilt head", zh: "歪头" },
  "move.sway": { en: "Body sway", zh: "身体摇摆" },
  "move.blink": { en: "Blink", zh: "眨眼" },
  "expr.neutral": { en: "Neutral", zh: "自然" },
  "expr.smile": { en: "Smile", zh: "微笑" },
  "expr.surprise": { en: "Surprised", zh: "惊讶" },
  "expr.wink": { en: "Wink", zh: "眨单眼" },
  "expr.halfLidded": { en: "Half-lidded", zh: "半闭眼" },
  "expr.closed": { en: "Eyes closed", zh: "闭眼" },
  "expr.shy": { en: "Shy", zh: "害羞" },
  "expr.sad": { en: "Sad", zh: "难过" },
  "expr.angry": { en: "Angry", zh: "生气" },
});

export const EXPRESSION_KEYS = ["neutral", "smile", "surprise", "wink", "halfLidded", "closed", "shy", "sad", "angry"];
export const MOVE_KEYS = { q: "nod", w: "shake", e: "tilt", r: "sway" };

// Pure mapping from a key event to an action (unit-tested).
export function actionFor(e) {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  const k = e.key;
  if (/^[1-9]$/.test(k)) return { type: "expression", name: EXPRESSION_KEYS[Number(k) - 1] };
  if (k === "0" || k === "Escape") return { type: "reset" };
  const lower = k.toLowerCase();
  if (MOVE_KEYS[lower]) return { type: "move", name: MOVE_KEYS[lower] };
  if (lower === "b") return { type: "blink" };
  if (k === "?" || lower === "h") return { type: "help" };
  return null;
}

function helpHtml() {
  const t = (k) => I.t(k);
  const row = (key, label) => `<tr><td><kbd>${key}</kbd></td><td>${label}</td></tr>`;
  return `<div class="dialog-head"><h2>${t("keys.title")}</h2><button class="icon-btn" data-close-keys aria-label="${t("keys.close")}">×</button></div>
  <div class="keys-grid" data-i18n-skip>
    <table><caption>${t("keys.expressions")}</caption>${EXPRESSION_KEYS.map((n, i) => row(i + 1, t("expr." + n))).join("")}${row("0 / Esc", t("keys.reset"))}</table>
    <table><caption>${t("keys.moves")}</caption>${Object.entries(MOVE_KEYS)
      .map(([k, n]) => row(k.toUpperCase(), t("move." + n)))
      .join("")}${row("B", t("move.blink"))}</table>
    <table><caption>${t("keys.other")}</caption>${row("Space", t("keys.play"))}${row("Ctrl/⌘ + S", t("keys.save"))}${row("Ctrl/⌘ + Z", t("keys.undo"))}${row("?", t("keys.help"))}</table>
  </div>`;
}

export function setupHotkeys(S) {
  const dialog = document.createElement("dialog");
  dialog.id = "keys-dialog";
  dialog.setAttribute("aria-labelledby", "keys-title");
  document.body.append(dialog);
  dialog.addEventListener("click", (e) => {
    if (e.target.closest("[data-close-keys]") || e.target === dialog) dialog.close();
  });
  const showHelp = () => {
    dialog.innerHTML = helpHtml();
    dialog.showModal();
  };
  window.addEventListener("keydown", (e) => {
    if (e.target.matches?.("input,textarea,select,[contenteditable]") || document.querySelector("dialog[open]:not(#keys-dialog)")) return;
    const a = actionFor(e);
    if (!a) return;
    if (a.type === "help") {
      e.preventDefault();
      return dialog.open ? dialog.close() : showHelp();
    }
    if (!S.state.project) return;
    if (a.type === "expression") S.setExpression(a.name);
    else if (a.type === "reset") {
      if (S.state.drawing) return; // Esc cancels drawing in app.js
      S.setExpression("neutral");
      S.state.move = null;
    } else if (a.type === "move") S.move(a.name);
    else if (a.type === "blink") S.state.testBlinkUntil = performance.now() + 450;
  });
  // Show the hint wherever a panel asks for it.
  new MutationObserver(() => {
    document.querySelectorAll("[data-hotkey-hint]:empty").forEach((el) => (el.textContent = I.t("keys.hint")));
  }).observe(document.querySelector("#inspector"), { childList: true });
  S.showHotkeys = showHelp;
}
