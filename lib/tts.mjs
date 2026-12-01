// Text-to-speech providers for the AI host. Every provider returns a WAV file
// (Buffer), because the editor's lip-sync decodes the audio to animate the mouth.
//
//  demo    - offline babble voice (lib/babble.mjs), always available
//  system  - the operating system's own voice: macOS `say`, Windows SAPI via
//            PowerShell, or `espeak-ng` on Linux. Offline, real words.
//  openai  - any OpenAI-compatible /audio/speech endpoint (needs an API key)
//  elevenlabs - ElevenLabs voices (needs an API key; pick any voice ID from
//            your ElevenLabs voice library)
//
// Text is passed to system voices through a file or stdin, never through a shell,
// so a message can't inject commands.

import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { babbleWav } from "./babble.mjs";
import { FFMPEG } from "./paths.mjs";

function run(cmd, args, { input = null, timeout = 30000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: [input == null ? "ignore" : "pipe", "ignore", "pipe"], windowsHide: true });
    let err = "";
    const timer = setTimeout(() => child.kill(), timeout);
    child.stderr.on("data", (d) => (err += d));
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      code === 0 ? resolve() : reject(Error(`${cmd} exited with ${code}: ${err.slice(0, 200)}`));
    });
    if (input != null) {
      child.stdin.on("error", () => {});
      child.stdin.end(input);
    }
  });
}

// Convert any audio file to the 24 kHz mono WAV the editor uses.
async function toWav(file, out) {
  await run(FFMPEG, ["-v", "error", "-y", "-i", file, "-ac", "1", "-ar", "24000", out]);
  return fs.readFile(out);
}

export function systemVoiceCommand(platform = process.platform) {
  if (platform === "darwin") return { cmd: "say", kind: "say" };
  if (platform === "win32") return { cmd: "powershell", kind: "sapi" };
  return { cmd: "espeak-ng", kind: "espeak" };
}

async function systemVoice(text, { voice = "", language = "en" } = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "ruic-tts-"));
  try {
    const { kind } = systemVoiceCommand();
    const txt = path.join(dir, "text.txt"),
      raw = path.join(dir, kind === "say" ? "speech.aiff" : "speech.wav"),
      out = path.join(dir, "out.wav");
    await fs.writeFile(txt, text, "utf8");
    if (kind === "say") await run("say", [...(voice ? ["-v", voice] : []), "-f", txt, "-o", raw]);
    else if (kind === "sapi") {
      // The script only reads the file path we created; the text itself never becomes code.
      const script =
        "Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; " +
        (voice ? "try { $s.SelectVoice($env:RUIC_VOICE) } catch {}; " : "") +
        "$s.SetOutputToWaveFile($env:RUIC_OUT); $s.Speak([IO.File]::ReadAllText($env:RUIC_TXT)); $s.Dispose()";
      await new Promise((resolve, reject) => {
        const child = spawn("powershell", ["-NoProfile", "-NonInteractive", "-Command", script], {
          env: { ...process.env, RUIC_OUT: raw, RUIC_TXT: txt, RUIC_VOICE: voice },
          stdio: "ignore",
          windowsHide: true,
        });
        const t = setTimeout(() => child.kill(), 30000);
        child.on("error", reject);
        child.on("exit", (c) => {
          clearTimeout(t);
          c === 0 ? resolve() : reject(Error("Windows speech failed"));
        });
      });
    } else {
      const args = ["-w", raw, "-f", txt];
      if (voice) args.unshift("-v", voice);
      else if (language === "zh") args.unshift("-v", "cmn");
      try {
        await run("espeak-ng", args);
      } catch {
        await run("espeak", args);
      }
    }
    return await toWav(raw, out);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

async function openaiSpeech(text, cfg, { fetchImpl = fetch } = {}) {
  const base = (cfg.baseUrl || "https://api.openai.com/v1").replace(/\/+$/, "");
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 45000);
  try {
    const r = await fetchImpl(base + "/audio/speech", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + cfg.apiKey },
      body: JSON.stringify({
        model: cfg.model || "gpt-4o-mini-tts",
        voice: cfg.voice || "alloy",
        input: text,
        response_format: "wav",
      }),
      signal: ctl.signal,
    });
    if (!r.ok) throw Error(`Speech service error ${r.status}: ${(await r.text()).slice(0, 200)}`);
    const bytes = Buffer.from(await r.arrayBuffer());
    // Re-encode so every provider gives the editor the same format.
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "ruic-tts-"));
    try {
      const raw = path.join(dir, "in.wav");
      await fs.writeFile(raw, bytes);
      return await toWav(raw, path.join(dir, "out.wav")).catch(() => bytes);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  } finally {
    clearTimeout(timer);
  }
}

export const ELEVENLABS_DEFAULTS = {
  baseUrl: "https://api.elevenlabs.io/v1",
  model: "eleven_multilingual_v2",
  voice: "JBFqnCBsd6RMkjVDRZzb", // "George", a default voice in ElevenLabs' own examples
};

// ElevenLabs returns MP3 (available on every plan); it's converted to WAV like the others.
async function elevenlabsSpeech(text, cfg, { fetchImpl = fetch } = {}) {
  const base = (cfg.baseUrl || ELEVENLABS_DEFAULTS.baseUrl).replace(/\/+$/, "");
  const voice = encodeURIComponent(cfg.voice || ELEVENLABS_DEFAULTS.voice);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 45000);
  try {
    const r = await fetchImpl(`${base}/text-to-speech/${voice}?output_format=mp3_44100_128`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "audio/mpeg", "xi-api-key": cfg.apiKey },
      body: JSON.stringify({ text, model_id: cfg.model || ELEVENLABS_DEFAULTS.model }),
      signal: ctl.signal,
    });
    if (!r.ok) throw Error(`ElevenLabs error ${r.status}: ${(await r.text()).slice(0, 200)}`);
    const bytes = Buffer.from(await r.arrayBuffer());
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "ruic-tts-"));
    try {
      const raw = path.join(dir, "in.mp3");
      await fs.writeFile(raw, bytes);
      return await toWav(raw, path.join(dir, "out.wav"));
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  } finally {
    clearTimeout(timer);
  }
}

// Returns { wav: Buffer, provider } and falls back to the demo voice if the chosen
// provider fails, so the host always says something.
export async function speak(text, cfg = {}, { pitch = 1, language = "en", fetchImpl } = {}) {
  const provider = cfg.provider || "demo";
  try {
    if (provider === "system") return { wav: await systemVoice(text, { voice: cfg.voice, language }), provider };
    if (provider === "openai") {
      if (!cfg.apiKey) throw Error("No API key for the speech service");
      return { wav: await openaiSpeech(text, cfg, { fetchImpl }), provider };
    }
    if (provider === "elevenlabs") {
      if (!cfg.apiKey) throw Error("No ElevenLabs API key");
      return { wav: await elevenlabsSpeech(text, cfg, { fetchImpl }), provider };
    }
  } catch (error) {
    return { wav: babbleWav(text, { pitch }), provider: "demo", fallbackReason: error.message };
  }
  return { wav: babbleWav(text, { pitch }), provider: "demo" };
}

