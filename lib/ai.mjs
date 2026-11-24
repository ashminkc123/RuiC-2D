// AI talking host: settings, memory and the chat pipeline.
//
//   message -> content filter -> (anime candidates) -> language model -> JSON
//           -> content filter on the reply -> text-to-speech -> WAV for lip-sync
//
// Settings (including API keys) are stored only on this computer in .data/ai.json,
// which is git-ignored. Keys are never sent back to the browser.

import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { checkText, blocklist } from "./moderation.mjs";
import { personality, personalityList, systemPrompt, EMOTIONS } from "./personalities.mjs";
import { findCandidates } from "./anime.mjs";
import { demoReply } from "./demo-brain.mjs";
import { speak, ELEVENLABS_DEFAULTS } from "./tts.mjs";

export const PROVIDERS = {
  chat: {
    demo: { label: "Demo (offline, no key)", needsKey: false },
    openai: { label: "OpenAI", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini", needsKey: true },
    anthropic: { label: "Anthropic Claude", baseUrl: "https://api.anthropic.com/v1", model: "claude-haiku-5-5", needsKey: true },
    ollama: { label: "Ollama (local, free)", baseUrl: "http://127.0.0.1:11434/v1", model: "llama3.2", needsKey: false },
    custom: { label: "Other OpenAI-compatible", baseUrl: "", model: "", needsKey: false },
  },
  tts: {
    demo: { label: "Demo babble voice (offline)", needsKey: false },
    system: { label: "Computer's built-in voice (offline)", needsKey: false },
    openai: { label: "OpenAI voices", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini-tts", voice: "alloy", needsKey: true },
    elevenlabs: { label: "ElevenLabs", ...ELEVENLABS_DEFAULTS, needsKey: true, voiceIsId: true },
  },
};

const DEFAULTS = {
  chat: { provider: "demo", model: "", baseUrl: "", apiKey: "" },
  tts: { provider: "demo", model: "", voice: "", baseUrl: "", apiKey: "" },
  memory: true,
  customPrompt: "",
  extraBlockedWords: [],
};

export function createAi(root, { fetchImpl = fetch } = {}) {
  // RUIC_DATA_DIR lets tests use a temporary folder instead of the real settings.
  const dataDir = process.env.RUIC_DATA_DIR || path.join(root, ".data");
  const configFile = path.join(dataDir, "ai.json");
  const memoryFile = path.join(dataDir, "host-memory.json");
  const audioDir = path.join(root, "exports", "host");

  async function readJson(file, fallback) {
    try {
      return JSON.parse(await fs.readFile(file, "utf8"));
    } catch {
      return fallback;
    }
  }
  async function writeJson(file, data) {
    await fs.mkdir(path.dirname(file), { recursive: true });
    const tmp = file + ".tmp-" + randomUUID();
    await fs.writeFile(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
    await fs.rename(tmp, file);
  }

  async function config() {
    const saved = await readJson(configFile, {});
    const cfg = {
      ...DEFAULTS,
      ...saved,
      chat: { ...DEFAULTS.chat, ...saved.chat },
      tts: { ...DEFAULTS.tts, ...saved.tts },
    };
    // Environment variables work too, so keys never have to be typed into the app.
    if (!cfg.chat.apiKey && cfg.chat.provider === "openai") cfg.chat.apiKey = process.env.OPENAI_API_KEY || "";
    if (!cfg.chat.apiKey && cfg.chat.provider === "anthropic") cfg.chat.apiKey = process.env.ANTHROPIC_API_KEY || "";
    if (!cfg.tts.apiKey && cfg.tts.provider === "elevenlabs") cfg.tts.apiKey = process.env.ELEVENLABS_API_KEY || "";
    if (!cfg.tts.apiKey && cfg.tts.provider === "openai")
      cfg.tts.apiKey = process.env.OPENAI_API_KEY || (cfg.chat.provider === "openai" ? cfg.chat.apiKey : "");
    return cfg;
  }

  const mask = (key) => (key ? "•••• " + key.slice(-4) : "");

  async function publicConfig() {
    const cfg = await config();
    return {
      chat: { ...cfg.chat, apiKey: undefined, hasKey: !!cfg.chat.apiKey, keyHint: mask(cfg.chat.apiKey) },
      tts: { ...cfg.tts, apiKey: undefined, hasKey: !!cfg.tts.apiKey, keyHint: mask(cfg.tts.apiKey) },
      memory: cfg.memory,
      customPrompt: cfg.customPrompt,
      extraBlockedWords: cfg.extraBlockedWords,
      providers: PROVIDERS,
      personalities: personalityList(),
    };
  }

  async function saveConfig(input) {
    const saved = await readJson(configFile, {});
    const next = { ...DEFAULTS, ...saved };
    for (const part of ["chat", "tts"]) {
      const v = input[part] || {};
      const prev = { ...DEFAULTS[part], ...saved[part] };
      const provider = PROVIDERS[part][v.provider] ? v.provider : prev.provider;
      next[part] = {
        provider,
        model: String(v.model ?? prev.model).slice(0, 120),
        voice: String(v.voice ?? prev.voice ?? "").slice(0, 80),
        baseUrl: validUrl(v.baseUrl ?? prev.baseUrl),
        // Empty means "keep the saved key" (only for the same service, so an OpenAI
        // key is never sent to ElevenLabs by mistake); "-" clears it.
        apiKey:
          v.apiKey === "-"
            ? ""
            : v.apiKey
              ? String(v.apiKey).trim().slice(0, 300)
              : provider === prev.provider
                ? prev.apiKey
                : "",
      };
    }
    if (typeof input.memory === "boolean") next.memory = input.memory;
    if (typeof input.customPrompt === "string") next.customPrompt = input.customPrompt.slice(0, 1200);
    if (Array.isArray(input.extraBlockedWords))
      next.extraBlockedWords = input.extraBlockedWords.map((w) => String(w).slice(0, 40)).slice(0, 200);
    await writeJson(configFile, next);
    return publicConfig();
  }

  function validUrl(u) {
    if (!u) return "";
    try {
      const url = new URL(String(u));
      if (!/^https?:$/.test(url.protocol)) throw 0;
      return url.toString().replace(/\/+$/, "");
    } catch {
      throw Error("Invalid base URL");
    }
  }

  async function memory() {
    return (await readJson(memoryFile, { facts: [] })).facts || [];
  }
  async function remember(text) {
    const facts = await memory();
    const clean = String(text).replace(/\s+/g, " ").trim().slice(0, 160);
    if (!clean || facts.some((f) => f.text.toLowerCase() === clean.toLowerCase())) return facts;
    // A newer "name is" fact replaces the old one.
    const filtered = /name is/i.test(clean) ? facts.filter((f) => !/name is/i.test(f.text)) : facts;
    const next = [...filtered, { text: clean, at: Date.now() }].slice(-30);
    await writeJson(memoryFile, { facts: next });
    return next;
  }
  async function forget() {
    await fs.rm(memoryFile, { force: true });
  }

  async function callModel(cfg, system, history, message) {
    const messages = [...history, { role: "user", content: message }];
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 45000);
    try {
      if (cfg.provider === "anthropic") {
        const base = cfg.baseUrl || PROVIDERS.chat.anthropic.baseUrl;
        const r = await fetchImpl(base + "/messages", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": cfg.apiKey,
            "anthropic-version": "2023-06-01",
          },
          body: JSON.stringify({ model: cfg.model || PROVIDERS.chat.anthropic.model, max_tokens: 400, system, messages }),
          signal: ctl.signal,
        });
        if (!r.ok) throw Error(`AI service error ${r.status}: ${(await r.text()).slice(0, 300)}`);
        const v = await r.json();
        return v.content?.map((c) => c.text || "").join("") || "";
      }
      const preset = PROVIDERS.chat[cfg.provider] || {};
      const base = (cfg.baseUrl || preset.baseUrl || "").replace(/\/+$/, "");
      if (!base) throw Error("Set a base URL for the AI service");
      const headers = { "Content-Type": "application/json" };
      if (cfg.apiKey) headers.Authorization = "Bearer " + cfg.apiKey;
      const r = await fetchImpl(base + "/chat/completions", {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: cfg.model || preset.model,
          temperature: 0.8,
          max_tokens: 400,
          messages: [{ role: "system", content: system }, ...messages],
        }),
        signal: ctl.signal,
      });
      if (!r.ok) throw Error(`AI service error ${r.status}: ${(await r.text()).slice(0, 300)}`);
      const v = await r.json();
      return v.choices?.[0]?.message?.content || "";
    } finally {
      clearTimeout(timer);
    }
  }

  async function cleanupAudio() {
    try {
      const files = (await fs.readdir(audioDir)).filter((f) => f.endsWith(".wav"));
      if (files.length <= 40) return;
      const stats = await Promise.all(files.map(async (f) => [f, (await fs.stat(path.join(audioDir, f))).mtimeMs]));
      stats.sort((a, b) => a[1] - b[1]);
      for (const [f] of stats.slice(0, stats.length - 40)) await fs.rm(path.join(audioDir, f), { force: true });
    } catch {}
  }

  // The main pipeline. Returns what the browser needs to animate and play the reply.
  async function chat(input) {
    const cfg = await config();
    const words = blocklist(cfg.extraBlockedWords);
    const language = input.language === "zh" ? "zh" : "en";
    const personalityId = String(input.personality || "idol");
    const p = personality(personalityId);
    const checked = checkText(input.message, { words });
    const started = Date.now();
    let reply, emotion, rememberFact = null, provider = cfg.chat.provider, note = null, anime = null;

    if (!checked.ok) {
      // Don't send filtered messages to the model at all.
      reply =
        checked.reason === "empty"
          ? language === "zh" ? "嗯？你想说什么？" : "Hm? What did you want to say?"
          : language === "zh" ? "这个话题我不聊哦，换一个吧！" : "Let's keep things friendly. Ask me something else!";
      emotion = "neutral";
      provider = "filter";
    } else {
      const facts = cfg.memory ? await memory() : [];
      if (p.usesAnime) {
        anime = await findCandidates(checked.text, { fetchImpl, offline: input.offline === true });
        if (anime.source === "offline") note = "anime-offline";
      }
      const history = (Array.isArray(input.history) ? input.history : [])
        .slice(-8)
        .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
        .map((m) => ({ role: m.role, content: m.content.slice(0, 600) }));
      let parsed = null;
      if (cfg.chat.provider !== "demo") {
        const system = systemPrompt({
          id: personalityId,
          customPrompt: cfg.customPrompt,
          memory: facts,
          candidates: anime?.candidates || null,
          language,
          characterName: String(input.characterName || "").slice(0, 60),
        });
        try {
          parsed = parseModelReply(await callModel(cfg.chat, system, history, checked.text));
        } catch (error) {
          note = "model-failed";
          parsed = { ...demoReply({ message: checked.text, personalityId, memory: facts, candidates: anime?.candidates, language }) };
          provider = "demo";
          parsed.error = error.message;
        }
      } else parsed = demoReply({ message: checked.text, personalityId, memory: facts, candidates: anime?.candidates, language });
      reply = parsed.reply;
      emotion = EMOTIONS.includes(parsed.emotion) ? parsed.emotion : guessEmotion(reply);
      rememberFact = parsed.remember || null;
      if (parsed.error) note = "model-failed: " + parsed.error;
      // Check what the model said too, before it is spoken.
      const out = checkText(reply, { words, maxLength: 900, allowInjection: true });
      if (!out.ok) {
        reply = language === "zh" ? "呃，我换个说法吧……我们聊点别的？" : "Oops, let me not say that. Shall we talk about something else?";
        emotion = "shy";
        rememberFact = null;
      } else reply = out.text;
      if (cfg.memory && rememberFact && checkText(rememberFact, { words }).ok) await remember(rememberFact);
    }

    let audioUrl = null,
      voice = null;
    if (input.speak !== false) {
      const spoken = await speak(reply, cfg.tts, { pitch: p.pitch, language, fetchImpl });
      await fs.mkdir(audioDir, { recursive: true });
      const name = "reply-" + randomUUID() + ".wav";
      await fs.writeFile(path.join(audioDir, name), spoken.wav);
      audioUrl = "/exports/host/" + name;
      voice = spoken.provider;
      if (spoken.fallbackReason) note = (note ? note + "; " : "") + "voice-fallback: " + spoken.fallbackReason;
      cleanupAudio();
    }
    return {
      reply,
      emotion,
      remembered: rememberFact,
      audioUrl,
      provider,
      voice,
      note,
      filtered: !checked.ok ? checked.reason : null,
      anime: anime ? { source: anime.source, basedOn: anime.basedOn?.title || null, titles: anime.candidates.map((c) => ({ title: c.title, url: c.url })) } : null,
      ms: Date.now() - started,
    };
  }

  // Express route handler. Returns true if it handled the request.
  async function route(req, res, p, { body, send }) {
    if (!p.startsWith("/api/ai/")) return false;
    const read = async () => JSON.parse((await body(req, 64 * 1024)).toString() || "{}");
    if (p === "/api/ai/config" && req.method === "GET") return send(res, 200, await publicConfig()), true;
    if (p === "/api/ai/config" && req.method === "POST") return send(res, 200, await saveConfig(await read())), true;
    if (p === "/api/ai/memory" && req.method === "GET") return send(res, 200, { facts: await memory() }), true;
    if (p === "/api/ai/memory" && req.method === "DELETE") return await forget(), send(res, 200, { facts: [] }), true;
    if (p === "/api/ai/chat" && req.method === "POST") return send(res, 200, await chat(await read())), true;
    if (p === "/api/ai/moderate" && req.method === "POST") {
      const cfg = await config();
      const v = await read();
      return send(res, 200, checkText(v.text, { words: blocklist(cfg.extraBlockedWords) })), true;
    }
    return false;
  }

  return { config, publicConfig, saveConfig, memory, remember, forget, chat, route };
}

// Models are asked for JSON, but some wrap it in text or code fences. Be forgiving.
export function parseModelReply(text) {
  const raw = String(text || "").trim();
  const start = raw.indexOf("{"),
    end = raw.lastIndexOf("}");
  if (start >= 0 && end > start) {
    try {
      const v = JSON.parse(raw.slice(start, end + 1));
      if (typeof v.reply === "string" && v.reply.trim())
        return { reply: cleanSpoken(v.reply), emotion: String(v.emotion || "").toLowerCase(), remember: typeof v.remember === "string" ? v.remember : null };
    } catch {}
  }
  return { reply: cleanSpoken(raw.replace(/```[a-z]*|```/g, "")), emotion: null, remember: null };
}

// Remove markdown and emoji so the voice reads clean sentences.
export function cleanSpoken(text) {
  return String(text)
    .replace(/[*_#`>]+/g, "")
    .replace(/\[(.*?)\]\((.*?)\)/g, "$1")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 900);
}

// Fallback when a model doesn't give an emotion.
export function guessEmotion(text) {
  const t = String(text).toLowerCase();
  if (/[!！]{1,}.*(great|love|yay|awesome|happy)|太好了|开心/.test(t) || /\b(yay|awesome|great|love)\b/.test(t)) return "happy";
  if (/\?!|wow|no way|really\?|哇|真的/.test(t)) return "surprised";
  if (/\b(sorry|sad|unfortunately|miss)\b|难过|抱歉/.test(t)) return "sad";
  if (/\b(hmph|annoying|ugh)\b|哼/.test(t)) return "angry";
  if (/\b(sleepy|tired|yawn|goodnight)\b|困|晚安/.test(t)) return "sleepy";
  if (/\b(hehe|just kidding|teasing)\b|嘿嘿/.test(t)) return "playful";
  return "neutral";
}
