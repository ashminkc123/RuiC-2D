// AI talking host panel ("AI host" tab in the right-hand pane).
//
// Type a message (or let Twitch viewers ask with !ask). The server (lib/ai.mjs)
// filters it, asks the chosen AI service, and returns a reply, an emotion and a WAV
// voice file. Here we show the reply, switch the avatar's expression to match the
// emotion, and play the voice through the editor so the existing lip-sync (now with
// vowel detection) animates the mouth. Replies are queued so they never overlap.

import { TwitchChat, shouldAnswer, validChannel } from "./twitch.js";

const I = globalThis.I18N || { t: (k) => k, lang: "en", add() {} };
I.add({
  "host.title": { en: "AI talking host", zh: "AI 对话主持" },
  "host.intro": {
    en: "Chat with your avatar. It replies out loud, lip-syncs and changes expression to match its mood.",
    zh: "和你的形象聊天。它会开口回答、对口型，并根据心情切换表情。",
  },
  "host.personality": { en: "Personality", zh: "人设" },
  "host.custom": { en: "Describe the personality", zh: "描述人设" },
  "host.customPlaceholder": {
    en: "e.g. A shy librarian who loves fantasy novels and speaks softly.",
    zh: "例如：一个害羞、喜欢奇幻小说、说话轻声细语的图书管理员。",
  },
  "host.placeholder": { en: "Say something… (Enter to send)", zh: "说点什么…（回车发送）" },
  "host.send": { en: "Send", zh: "发送" },
  "host.stop": { en: "Stop", zh: "停止" },
  "host.speak": { en: "Speak replies out loud", zh: "朗读回复" },
  "host.thinking": { en: "Thinking…", zh: "思考中…" },
  "host.you": { en: "You", zh: "你" },
  "host.empty": { en: "No messages yet. Try one of these:", zh: "还没有消息，试试这些：" },
  "host.try1": { en: "Hi! My name is Sam.", zh: "你好！我叫小明。" },
  "host.try2": { en: "Recommend a cosy anime like Frieren", zh: "推荐一部像《葬送的芙莉莲》一样治愈的番" },
  "host.try3": { en: "Tell me a fun fact!", zh: "讲个冷知识！" },
  "host.record": { en: "Record as video", zh: "录成视频" },
  "host.replay": { en: "Replay", zh: "重播" },
  "host.offlineAnime": { en: "Offline sample data (AniList unreachable)", zh: "离线示例数据（无法连接 AniList）" },
  "host.basedOn": { en: "Based on {title}", zh: "参考《{title}》" },
  "host.filtered": { en: "Filtered — not sent to the AI", zh: "已过滤，未发送给 AI" },
  "host.voiceFallback": { en: "Voice service failed, so the demo voice was used: {why}", zh: "语音服务出错，已改用演示语音：{why}" },
  "host.fallback": { en: "The AI service failed, so the offline demo answered.", zh: "AI 服务出错，已由离线演示回答。" },
  "host.memory": { en: "Memory", zh: "记忆" },
  "host.memoryOn": { en: "Remember facts about me between chats", zh: "在对话之间记住关于我的事" },
  "host.memoryNone": { en: "Nothing remembered yet.", zh: "暂时没有记住任何事。" },
  "host.forget": { en: "Forget everything", zh: "全部忘记" },
  "host.forgotten": { en: "Memory cleared", zh: "记忆已清除" },
  "host.memoryNote": {
    en: "Stored only on this computer (.data/host-memory.json). It is included in messages to the AI service.",
    zh: "只保存在本机（.data/host-memory.json），会随消息一起发给 AI 服务。",
  },
  "host.settings": { en: "AI and voice settings", zh: "AI 与语音设置" },
  "host.chatProvider": { en: "AI service", zh: "AI 服务" },
  "host.model": { en: "Model", zh: "模型" },
  "host.baseUrl": { en: "Base URL", zh: "接口地址" },
  "host.apiKey": { en: "API key", zh: "API 密钥" },
  "host.keySaved": { en: "Saved: {hint} (leave blank to keep, '-' to remove)", zh: "已保存：{hint}（留空保留，填 - 删除）" },
  "host.ttsProvider": { en: "Voice", zh: "语音" },
  "host.voiceName": { en: "Voice name (optional)", zh: "音色名称（可选）" },
  "host.voiceId": { en: "Voice ID", zh: "音色 ID" },
  "host.voiceIdHelp": {
    en: "Copy a voice ID from your ElevenLabs Voice Library (Voices → ⋯ → Copy voice ID). Leave blank for the default voice.",
    zh: "从 ElevenLabs 音色库复制音色 ID（Voices → ⋯ → Copy voice ID）。留空则使用默认音色。",
  },
  "host.ttsModel": { en: "Voice model", zh: "语音模型" },
  "host.blocked": { en: "Extra blocked words (one per line)", zh: "额外屏蔽词（每行一个）" },
  "host.save": { en: "Save settings", zh: "保存设置" },
  "host.saved": { en: "AI settings saved on this computer", zh: "AI 设置已保存到本机" },
  "host.privacyLocal": { en: "Messages stay on this computer.", zh: "消息只在本机处理。" },
  "host.privacyCloud": {
    en: "Messages and remembered facts are sent to {name}. Don't share private information.",
    zh: "消息和记忆会发送给 {name}。请勿分享隐私信息。",
  },
  "host.twitch": { en: "Stream chat co-host (Twitch)", zh: "直播弹幕副主持（Twitch）" },
  "host.twitchIntro": {
    en: "Viewers type “{trigger} question” in your Twitch chat and the host answers out loud. Read-only: it never posts to Twitch.",
    zh: "观众在 Twitch 聊天里输入「{trigger} 问题」，主持人会开口回答。只读，不会在 Twitch 发言。",
  },
  "host.channel": { en: "Channel name", zh: "频道名" },
  "host.trigger": { en: "Trigger", zh: "触发词" },
  "host.cooldown": { en: "Seconds between answers", zh: "回答间隔（秒）" },
  "host.connect": { en: "Connect", zh: "连接" },
  "host.disconnect": { en: "Disconnect", zh: "断开" },
  "host.status.connecting": { en: "Connecting…", zh: "连接中…" },
  "host.status.connected": { en: "Connected — listening", zh: "已连接，正在收听" },
  "host.status.closed": { en: "Not connected", zh: "未连接" },
  "host.status.error": { en: "Connection error", zh: "连接出错" },
  "host.twitchStats": { en: "Answered {a} · skipped {s} · waiting {q}", zh: "已回答 {a} · 跳过 {s} · 排队 {q}" },
  "host.badChannel": { en: "Enter a valid Twitch channel name", zh: "请输入有效的 Twitch 频道名" },
  "host.asks": { en: "{name} asks: {q}", zh: "{name} 问：{q}" },
  "emotion.neutral": { en: "neutral", zh: "平静" },
  "emotion.happy": { en: "happy", zh: "开心" },
  "emotion.playful": { en: "playful", zh: "调皮" },
  "emotion.surprised": { en: "surprised", zh: "惊讶" },
  "emotion.shy": { en: "shy", zh: "害羞" },
  "emotion.sad": { en: "sad", zh: "难过" },
  "emotion.angry": { en: "angry", zh: "生气" },
  "emotion.sleepy": { en: "sleepy", zh: "困" },
  "export.mp4.title": { en: "MP4 video + voice", zh: "MP4 视频 + 配音" },
  "export.mp4.note": { en: "For TikTok, Instagram, YouTube Shorts and phones · 1080 × 1080", zh: "适合抖音、Instagram、YouTube Shorts 和手机 · 1080 × 1080" },
  "export.mp4.pill": { en: "Share", zh: "分享" },
  "export.gif.title": { en: "Animated GIF", zh: "GIF 动图" },
  "export.gif.note": { en: "Looping, silent, 540 px · up to 15 seconds", zh: "循环、无声、540 像素 · 最长 15 秒" },
  "export.web.title": { en: "Shareable web page (.zip)", zh: "可分享网页（.zip）" },
  "export.web.note": {
    en: "Upload to Netlify Drop, GitHub Pages or itch.io to get a link anyone can open",
    zh: "上传到 Netlify Drop、GitHub Pages 或 itch.io，即可获得任何人都能打开的链接",
  },
  "export.web.preview": { en: "Preview the web page ↗", zh: "预览网页 ↗" },
  "export.web.busy": { en: "Packing the web page…", zh: "正在打包网页…" },
  "export.web.done": {
    en: "Web page exported. See README.txt inside the zip for how to publish it.",
    zh: "网页已导出。发布方法见压缩包里的 README.txt。",
  },
  "export.converting": { en: "Recording finished — converting…", zh: "录制完成，正在转换…" },
  "export.done.mp4": { en: "Exported as MP4", zh: "已导出 MP4" },
  "export.done.gif": { en: "Exported as GIF", zh: "已导出 GIF" },
});

// AI emotion -> avatar expression.
export const EMOTION_TO_EXPRESSION = {
  neutral: "neutral",
  happy: "smile",
  playful: "wink",
  surprised: "surprise",
  shy: "shy",
  sad: "sad",
  angry: "angry",
  sleepy: "halfLidded",
};

// localStorage can be unavailable (private mode, tests); fall back quietly.
const store = {
  get(k) {
    try {
      return globalThis.localStorage?.getItem(k) ?? null;
    } catch {
      return null;
    }
  },
  set(k, v) {
    try {
      globalThis.localStorage?.setItem(k, v);
    } catch {}
  },
};

const host = {
  log: [],
  queue: [],
  busy: false,
  personality: store.get("ruic-host-personality") || "idol",
  speak: store.get("ruic-host-speak") !== "0",
  config: null,
  memory: [],
  twitch: null,
  twitchStatus: "closed",
  twitchStats: { a: 0, s: 0 },
  twitchLast: new Map(),
  lastTwitchAnswer: 0,
  current: null,
};
let S = null; // studio helpers from app.js

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const t = (k, v) => I.t(k, v);

export function setupHost(studio) {
  S = studio;
  const inspector = document.querySelector("#inspector");
  inspector.addEventListener("click", onClick);
  inspector.addEventListener("change", onChange);
  inspector.addEventListener("keydown", (e) => {
    if (e.target.id === "host-input" && e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      send();
    }
  });
}

async function loadConfig() {
  try {
    host.config = await S.api("/api/ai/config");
    host.memory = (await S.api("/api/ai/memory")).facts;
  } catch (e) {
    S.showError(e);
  }
  if (S.state.mode === "host") renderHost(document.querySelector("#inspector"));
}

function providerName(part = "chat") {
  const c = host.config;
  if (!c) return "";
  return c.providers[part][c[part].provider]?.label || c[part].provider;
}

function isLocal() {
  const p = host.config?.chat.provider;
  return !p || p === "demo" || p === "ollama";
}

export function renderHost(container) {
  if (!host.config) {
    container.innerHTML = `<div class="panel-heading"><h2>${esc(t("host.title"))}</h2></div><p class="note" style="padding:15px">${esc(t("host.thinking"))}</p>`;
    loadConfig();
    return;
  }
  const c = host.config;
  const personas = c.personalities;
  const current = personas.find((p) => p.id === host.personality) || personas[0];
  const lang = I.lang === "zh" ? "zh" : "en";
  const options = (part) =>
    Object.entries(c.providers[part])
      .map(([id, v]) => `<option value="${id}" ${c[part].provider === id ? "selected" : ""}>${esc(v.label)}</option>`)
      .join("");
  const preset = c.providers.chat[c.chat.provider] || {};
  const ttsPreset = c.providers.tts[c.tts.provider] || {};
  container.innerHTML = `
  <div class="panel-heading"><h2>${esc(t("host.title"))}</h2><span class="pill" title="${esc(providerName())}">${esc(providerName().split(" (")[0])}</span></div>
  <section class="inspector-section host-section">
    <p>${esc(t("host.intro"))}</p>
    <label class="host-field"><span>${esc(t("host.personality"))}</span>
      <select id="host-personality" data-i18n-skip>${personas
        .map((p) => `<option value="${p.id}" ${p.id === current.id ? "selected" : ""}>${esc(p.name[lang])}</option>`)
        .join("")}</select></label>
    <p class="inspector-note">${esc(current.description[lang])}</p>
    ${
      current.id === "custom"
        ? `<label class="host-field stacked"><span>${esc(t("host.custom"))}</span><textarea id="host-custom" rows="3" maxlength="1200" placeholder="${esc(t("host.customPlaceholder"))}" data-i18n-skip>${esc(c.customPrompt)}</textarea></label>`
        : ""
    }
    <div id="host-log" class="host-log" role="log" aria-live="polite" aria-label="${esc(t("host.title"))}" data-i18n-skip>${logHtml()}</div>
    <div class="host-compose">
      <textarea id="host-input" rows="2" maxlength="500" placeholder="${esc(t("host.placeholder"))}" aria-label="${esc(t("host.placeholder"))}" data-i18n-skip></textarea>
      <div class="host-actions">
        <button class="primary" id="host-send" data-i18n-skip>${S.icon("spark")}${esc(t("host.send"))}</button>
        <button class="secondary" id="host-stop" data-i18n-skip ${host.busy || host.queue.length ? "" : "disabled"}>${esc(t("host.stop"))}</button>
      </div>
      <label class="field"><span>${esc(t("host.speak"))}</span><input type="checkbox" id="host-speak" ${host.speak ? "checked" : ""}></label>
      <p class="inspector-note host-privacy">${esc(isLocal() ? t("host.privacyLocal") : t("host.privacyCloud", { name: providerName() }))}</p>
    </div>
  </section>
  <section class="inspector-section">
    <h3>${esc(t("host.memory"))}</h3>
    <label class="field"><span>${esc(t("host.memoryOn"))}</span><input type="checkbox" id="host-memory-on" ${c.memory ? "checked" : ""}></label>
    <ul class="host-memory" data-i18n-skip>${host.memory.length ? host.memory.map((m) => `<li>${esc(m.text)}</li>`).join("") : `<li class="muted">${esc(t("host.memoryNone"))}</li>`}</ul>
    <button class="secondary full" id="host-forget" ${host.memory.length ? "" : "disabled"}>${esc(t("host.forget"))}</button>
    <p class="inspector-note">${esc(t("host.memoryNote"))}</p>
  </section>
  <section class="inspector-section">
    <details class="host-details"><summary>${esc(t("host.settings"))}</summary>
      <label class="host-field"><span>${esc(t("host.chatProvider"))}</span><select id="host-chat-provider" data-i18n-skip>${options("chat")}</select></label>
      ${
        c.chat.provider === "demo"
          ? ""
          : `<label class="host-field"><span>${esc(t("host.model"))}</span><input id="host-chat-model" value="${esc(c.chat.model)}" placeholder="${esc(preset.model || "")}" autocomplete="off"></label>
      <label class="host-field"><span>${esc(t("host.baseUrl"))}</span><input id="host-chat-base" value="${esc(c.chat.baseUrl)}" placeholder="${esc(preset.baseUrl || "https://…")}" autocomplete="off"></label>
      ${
        preset.needsKey || c.chat.provider === "custom"
          ? `<label class="host-field"><span>${esc(t("host.apiKey"))}</span><input id="host-chat-key" type="password" autocomplete="off" placeholder="${esc(c.chat.hasKey ? t("host.keySaved", { hint: c.chat.keyHint }) : "sk-…")}"></label>`
          : ""
      }`
      }
      <label class="host-field"><span>${esc(t("host.ttsProvider"))}</span><select id="host-tts-provider" data-i18n-skip>${options("tts")}</select></label>
      ${
        c.tts.provider === "demo"
          ? ""
          : `<label class="host-field"><span>${esc(t(ttsPreset.voiceIsId ? "host.voiceId" : "host.voiceName"))}</span><input id="host-tts-voice" value="${esc(c.tts.voice)}" placeholder="${esc(ttsPreset.voice || "")}" autocomplete="off" data-i18n-skip></label>
      ${ttsPreset.voiceIsId ? `<p class="inspector-note">${esc(t("host.voiceIdHelp"))}</p><label class="host-field"><span>${esc(t("host.ttsModel"))}</span><input id="host-tts-model" value="${esc(c.tts.model)}" placeholder="${esc(ttsPreset.model || "")}" autocomplete="off" data-i18n-skip></label>` : ""}
      ${
        ttsPreset.needsKey
          ? `<label class="host-field"><span>${esc(t("host.apiKey"))}</span><input id="host-tts-key" type="password" autocomplete="off" placeholder="${esc(c.tts.hasKey ? t("host.keySaved", { hint: c.tts.keyHint }) : "sk-…")}"></label>`
          : ""
      }`
      }
      <label class="host-field stacked"><span>${esc(t("host.blocked"))}</span><textarea id="host-blocked" rows="2" data-i18n-skip>${esc((c.extraBlockedWords || []).join("\n"))}</textarea></label>
      <button class="primary full" id="host-save">${esc(t("host.save"))}</button>
    </details>
  </section>
  <section class="inspector-section">
    <h3>${esc(t("host.twitch"))}</h3>
    <p class="inspector-note">${esc(t("host.twitchIntro", { trigger: store.get("ruic-twitch-trigger") || "!ask" }))}</p>
    <label class="host-field"><span>${esc(t("host.channel"))}</span><input id="twitch-channel" value="${esc(store.get("ruic-twitch-channel") || "")}" placeholder="your_channel" autocomplete="off" data-i18n-skip></label>
    <label class="host-field"><span>${esc(t("host.trigger"))}</span><input id="twitch-trigger" value="${esc(store.get("ruic-twitch-trigger") || "!ask")}" maxlength="20" data-i18n-skip></label>
    <label class="host-field"><span>${esc(t("host.cooldown"))}</span><input id="twitch-cooldown" type="number" min="5" max="600" value="${Number(store.get("ruic-twitch-cooldown") || 20)}"></label>
    <div class="device-status ${host.twitchStatus === "connected" ? "running" : ""}" id="twitch-status"><i class="dot"></i>${esc(t("host.status." + host.twitchStatus))}</div>
    <p class="inspector-note" id="twitch-stats">${esc(t("host.twitchStats", { a: host.twitchStats.a, s: host.twitchStats.s, q: host.queue.filter((x) => x.source === "twitch").length }))}</p>
    <button class="${host.twitch ? "secondary" : "primary"} full" id="twitch-toggle">${esc(host.twitch ? t("host.disconnect") : t("host.connect"))}</button>
  </section>`;
  const log = container.querySelector("#host-log");
  log.scrollTop = log.scrollHeight;
}

function logHtml() {
  if (!host.log.length)
    return `<p class="muted">${esc(t("host.empty"))}</p><div class="host-suggestions">${["host.try1", "host.try2", "host.try3"]
      .map((k) => `<button class="quiet small" data-host-suggest="${esc(t(k))}">${esc(t(k))}</button>`)
      .join("")}</div>`;
  return host.log
    .map((m, i) => {
      if (m.role === "user")
        return `<div class="host-msg user"><b>${esc(m.who || t("host.you"))}</b><p>${esc(m.text)}</p>${m.filtered ? `<small class="warn">${esc(t("host.filtered"))}</small>` : ""}</div>`;
      if (m.role === "pending") return `<div class="host-msg bot pending"><p>${esc(t("host.thinking"))}</p></div>`;
      const anime = m.anime?.titles?.length
        ? `<div class="host-anime">${m.anime.basedOn ? `<small>${esc(t("host.basedOn", { title: m.anime.basedOn }))}</small>` : ""}${m.anime.source === "offline" ? `<small class="warn">${esc(t("host.offlineAnime"))}</small>` : ""}<div>${m.anime.titles
            .slice(0, 5)
            .map((a) => (a.url ? `<a href="${esc(a.url)}" target="_blank" rel="noopener noreferrer">${esc(a.title)}</a>` : `<span>${esc(a.title)}</span>`))
            .join("")}</div></div>`
        : "";
      return `<div class="host-msg bot"><b>${esc(m.who)}</b><span class="host-emotion">${esc(t("emotion." + m.emotion))}</span><p>${esc(m.text)}</p>${anime}${m.fallback ? `<small class="warn">${esc(t("host.fallback"))}</small>` : ""}${m.voiceFallback ? `<small class="warn">${esc(t("host.voiceFallback", { why: m.voiceFallback }))}</small>` : ""}${
        m.audioUrl
          ? `<div class="host-msg-actions"><button class="text-btn" data-host-replay="${i}">${esc(t("host.replay"))}</button><button class="text-btn" data-host-record="${i}">${esc(t("host.record"))}</button></div>`
          : ""
      }</div>`;
    })
    .join("");
}

function refreshLog() {
  const log = document.querySelector("#host-log");
  if (!log) return;
  log.innerHTML = logHtml();
  log.scrollTop = log.scrollHeight;
  const stop = document.querySelector("#host-stop");
  if (stop) stop.disabled = !(host.busy || host.queue.length);
  const stats = document.querySelector("#twitch-stats");
  if (stats)
    stats.textContent = t("host.twitchStats", {
      a: host.twitchStats.a,
      s: host.twitchStats.s,
      q: host.queue.filter((x) => x.source === "twitch").length,
    });
}

function send() {
  const input = document.querySelector("#host-input");
  const text = input?.value.trim();
  if (!text) return;
  input.value = "";
  ask(text);
}

// Public: queue a question for the host.
export function ask(text, { source = "you", who = null } = {}) {
  host.queue.push({ text, source, who });
  host.log.push({ role: "user", text, who: who || t("host.you") });
  host.log = host.log.slice(-60);
  refreshLog();
  next();
}

function characterName() {
  const name = S.state.project?.name || "";
  return (I.tr ? I.tr(name) : name) || "";
}

function history() {
  return host.log
    .filter((m) => m.role === "user" || m.role === "bot")
    .slice(-9, -1)
    .map((m) => ({ role: m.role === "user" ? "user" : "assistant", content: m.text }));
}

async function next() {
  if (host.busy || !host.queue.length) return;
  host.busy = true;
  const item = host.queue.shift();
  const userEntry = [...host.log].reverse().find((m) => m.role === "user" && m.text === item.text);
  const pending = { role: "pending" };
  host.log.push(pending);
  refreshLog();
  let r;
  try {
    r = await S.api("/api/ai/chat", {
      message: item.text,
      personality: host.personality,
      history: history(),
      speak: host.speak,
      language: I.lang === "zh" ? "zh" : "en",
      characterName: characterName(),
    });
  } catch (e) {
    host.log = host.log.filter((m) => m !== pending);
    host.busy = false;
    S.showError(e);
    refreshLog();
    return next();
  }
  host.log = host.log.filter((m) => m !== pending);
  if (r.filtered && userEntry) userEntry.filtered = true;
  const entry = {
    role: "bot",
    who: characterName() || "AI",
    text: r.reply,
    emotion: r.emotion,
    audioUrl: r.audioUrl,
    anime: r.anime,
    fallback: r.provider === "demo" && host.config?.chat.provider !== "demo",
    voiceFallback: /voice-fallback: /.test(r.note || "") ? r.note.split("voice-fallback: ")[1].slice(0, 160) : null,
  };
  host.log.push(entry);
  if (r.remembered) host.memory = (await S.api("/api/ai/memory").catch(() => ({ facts: host.memory }))).facts;
  refreshLog();
  if (S.state.mode === "host" && r.remembered) renderHost(document.querySelector("#inspector"));
  await speakEntry(entry);
}

async function speakEntry(entry, { record = null } = {}) {
  S.setExpression(EMOTION_TO_EXPRESSION[entry.emotion] || "neutral");
  if (!entry.audioUrl) {
    setTimeout(finish, 2500);
    return;
  }
  try {
    await S.loadAudio(entry.audioUrl, entry.who, { quiet: true });
    if (record) {
      await S.recordAnimation(record);
      host.busy = false;
      return;
    }
    host.current = entry;
    S.state.playOnce = true;
    S.state.onPlayEnd = finish;
    await S.play();
  } catch (e) {
    S.showError(e);
    finish();
  }
}

function finish() {
  S.state.onPlayEnd = null;
  host.current = null;
  // Relax back to neutral shortly after speaking.
  setTimeout(() => {
    if (!host.busy) S.setExpression("neutral");
  }, 900);
  host.busy = false;
  refreshLog();
  next();
}

function stop() {
  host.queue = [];
  S.state.playOnce = false;
  S.pause();
  finish();
}

async function saveSettings() {
  const v = (id) => document.querySelector(id)?.value;
  const body = {
    chat: { provider: v("#host-chat-provider"), model: v("#host-chat-model"), baseUrl: v("#host-chat-base"), apiKey: v("#host-chat-key") || "" },
    tts: { provider: v("#host-tts-provider"), voice: v("#host-tts-voice"), model: v("#host-tts-model"), apiKey: v("#host-tts-key") || "" },
    extraBlockedWords: (v("#host-blocked") || "").split("\n").map((w) => w.trim()).filter(Boolean),
  };
  if (document.querySelector("#host-custom")) body.customPrompt = v("#host-custom");
  host.config = await S.api("/api/ai/config", body);
  S.toast(t("host.saved"));
  renderHost(document.querySelector("#inspector"));
}

function connectTwitch() {
  const channel = document.querySelector("#twitch-channel").value.trim();
  if (!validChannel(channel)) return S.toast(t("host.badChannel"));
  const trigger = document.querySelector("#twitch-trigger").value.trim() || "!ask";
  const cooldown = Math.max(5, Number(document.querySelector("#twitch-cooldown").value) || 20);
  store.set("ruic-twitch-channel", channel);
  store.set("ruic-twitch-trigger", trigger);
  store.set("ruic-twitch-cooldown", String(cooldown));
  host.twitch = new TwitchChat({
    channel,
    onStatus(status) {
      host.twitchStatus = status;
      const el = document.querySelector("#twitch-status");
      if (el) {
        el.classList.toggle("running", status === "connected");
        el.innerHTML = `<i class="dot"></i>${esc(t("host.status." + status))}`;
      }
    },
    onMessage(m) {
      const now = Date.now();
      const decision = shouldAnswer(m, { trigger, userCooldownMs: 60000, lastByUser: host.twitchLast, now });
      // Global pace: at most one viewer question per cooldown, and a short queue.
      const waiting = host.queue.filter((x) => x.source === "twitch").length;
      if (!decision.ok || now - host.lastTwitchAnswer < cooldown * 1000 || waiting >= 3) {
        if (decision.reason !== "no-trigger") host.twitchStats.s++;
        refreshLog();
        return;
      }
      host.twitchLast.set(m.user, now);
      host.lastTwitchAnswer = now;
      host.twitchStats.a++;
      ask(t("host.asks", { name: m.name, q: decision.question }), { source: "twitch", who: "Twitch · " + m.name });
    },
  });
  host.twitch.connect();
  renderHost(document.querySelector("#inspector"));
}

async function onClick(e) {
  const b = e.target.closest("button");
  if (!b || S.state.mode !== "host") return;
  try {
    if (b.id === "host-send") send();
    else if (b.id === "host-stop") stop();
    else if (b.dataset.hostSuggest) ask(b.dataset.hostSuggest);
    else if (b.dataset.hostReplay !== undefined) {
      if (host.busy) return;
      host.busy = true;
      await speakEntry(host.log[Number(b.dataset.hostReplay)]);
    } else if (b.dataset.hostRecord !== undefined) {
      if (host.busy) return;
      host.busy = true;
      await speakEntry(host.log[Number(b.dataset.hostRecord)], { record: "mp4" });
    } else if (b.id === "host-forget") {
      host.memory = (await S.api("/api/ai/memory", undefined, false, "DELETE")).facts;
      S.toast(t("host.forgotten"));
      renderHost(document.querySelector("#inspector"));
    } else if (b.id === "host-save") await saveSettings();
    else if (b.id === "twitch-toggle") {
      if (host.twitch) {
        host.twitch.close();
        host.twitch = null;
        renderHost(document.querySelector("#inspector"));
      } else connectTwitch();
    }
  } catch (err) {
    S.showError(err);
  }
}

async function onChange(e) {
  if (S.state.mode !== "host") return;
  const id = e.target.id;
  try {
    if (id === "host-personality") {
      host.personality = e.target.value;
      store.set("ruic-host-personality", host.personality);
      renderHost(document.querySelector("#inspector"));
    } else if (id === "host-speak") {
      host.speak = e.target.checked;
      store.set("ruic-host-speak", host.speak ? "1" : "0");
    } else if (id === "host-memory-on") {
      host.config = await S.api("/api/ai/config", { memory: e.target.checked });
    } else if (id === "host-chat-provider" || id === "host-tts-provider") {
      // Show the right fields for the chosen provider before saving.
      const part = id === "host-chat-provider" ? "chat" : "tts";
      host.config = { ...host.config, [part]: { ...host.config[part], provider: e.target.value, model: "", baseUrl: "", voice: "" } };
      renderHost(document.querySelector("#inspector"));
      document.querySelector(".host-details").open = true;
    } else if (id === "host-custom") {
      host.config = await S.api("/api/ai/config", { customPrompt: e.target.value });
    }
  } catch (err) {
    S.showError(err);
  }
}

export const __host = host;
