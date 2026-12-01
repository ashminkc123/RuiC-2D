# ICT313 improvements to RuiC-2D

This project builds on **RuiC-2D** by HRuiCcc (MIT licence), a local 2D avatar editor that turns one anime illustration into a character that blinks, lip-syncs and can be streamed through OBS. The original code is credited and its licence is kept in `LICENSE`.

This document separates **what already existed** from **what was added**, explains how each addition works and why it was designed that way, and lists known limitations.

## Starting point (upstream commit `951f4a5`)

| Area | Already in RuiC-2D |
| --- | --- |
| Editor | Import an image or layered PSD, automatic face layers and rig, outline editing, timeline keyframes, undo |
| Animation | Head/body/eye/mouth/tail/hair motion, six expressions, idle breathing and blinking |
| Lip-sync | Mouth opens with the **volume** of a voice clip or microphone; mouth shape wobbled with a sine wave |
| Live | Microphone, webcam face tracking (MediaPipe, local), OBS browser-source output |
| Export | Editable `.yxavatar`, `.mavatar`, transparent PNG, WebM video |
| AI | Optional image generation through a signed-in OpenAI Codex CLI only |
| Language | Chinese only, text written directly into the code |
| Code | Working, but packed onto very long lines (up to 2,500 characters); 6 automated tests |
| Platforms | One-click launcher for macOS only; no continuous integration |

## What was added

| # | Feature | Main files | Tests |
| --- | --- | --- | --- |
| 1 | Readable source (Prettier/Black, no behaviour change) | all source files | existing 6 still pass |
| 2 | English interface + English/中文 switch | `public/i18n.js`, `public/i18n-en.js` | `tests/i18n.test.mjs` |
| 3 | AI talking host (chat → voice → lip-sync → emotion) | `lib/ai.mjs`, `public/host.js` | `tests/ai.test.mjs`, `tests/api.test.mjs` |
| 4 | Emotion-aware expressions (shy, sad, angry added) | `public/app.js`, `public/host.js` | `tests/ui-logic.test.mjs` |
| 5 | Personality presets incl. custom | `lib/personalities.mjs` | `tests/ai.test.mjs` |
| 6 | Memory with view and delete | `lib/ai.mjs` | `tests/ai.test.mjs`, `tests/api.test.mjs` |
| 7 | AniMatch anime guide grounded in AniList | `lib/anime.mjs` | `tests/anime.test.mjs` |
| 8 | Content filter (input and output) | `lib/moderation.mjs` | `tests/moderation.test.mjs` |
| 9 | Choice of AI provider (offline demo, OpenAI, Anthropic, Ollama, any OpenAI-compatible) | `lib/ai.mjs` | `tests/ai.test.mjs` |
| 10 | Speech: offline demo voice, the computer's own voice, OpenAI voices, ElevenLabs | `lib/babble.mjs`, `lib/tts.mjs` | `tests/voice.test.mjs`, `tests/ai.test.mjs` |
| 11 | Phoneme (vowel) lip-sync | `public/visemes.js` | `tests/voice.test.mjs` |
| 12 | Twitch chat co-host (read-only) | `public/twitch.js` | `tests/twitch.test.mjs` |
| 13 | Hand-gesture shortcuts | `public/gestures.js`, `public/mediapipe/gesture-worker.js` | `tests/ui-logic.test.mjs` |
| 14 | Expression and move hotkeys | `public/hotkeys.js` | `tests/ui-logic.test.mjs` |
| 15 | Eyes follow the mouse | `public/app.js` | manual |
| 16 | MP4 and GIF export | `lib/convert.mjs` | `tests/convert.test.mjs`, `tests/api.test.mjs` |
| 17 | Shareable web page export | `tools/pipeline.py` (`export_web`), `public/share.html`, `public/share.js` | `tests/api.test.mjs` |
| 18 | Guided first-run tour | `public/tour.js` | manual |
| 19 | Accessibility pass | `public/features.css`, `public/index.html` | manual |
| 20 | Windows one-click launcher | `Start RuiC-2D (Windows).bat` | manual (Windows) |
| 21 | Automated tests on every push (Linux + Windows) | `.github/workflows/ci.yml` | — |
| 22 | Windows desktop app (Electron) with bundled Python and FFmpeg, built by GitHub Actions; separate user-data folder; automatic software-graphics fallback | `desktop/`, `scripts/desktop/`, `lib/paths.mjs`, `.github/workflows/desktop.yml` | `npm run desktop:smoke` |
| 23 | KoeChara branding and icon (with RuiC-2D credit) | `public/index.html`, `public/brand/koechara*.png`, `desktop/icon.*` | manual |

Automated tests went from **6 to 69**.

## How the main features work

### English interface (feature 2)
The original interface had Chinese text written directly into HTML templates. Rewriting about 660 strings by hand would touch almost every line and risk breaking things, so two mechanisms were used:

1. **A translator for the original interface.** `i18n.js` walks the page's text and the `title`, `aria-label`, `placeholder` and `alt` attributes, and replaces Chinese with English from a 790-entry dictionary. A `MutationObserver` keeps translating as panels re-render, so toasts and server error messages are covered too. Dynamic text such as "14 个独立像素层" is handled by translating each Chinese run separately and by a few patterns.
2. **Keyed strings for new features.** New code uses `I18N.t("host.title")` with both languages side by side, which is the cleaner long-term approach.

*Trade-off:* the translator runs after the page renders, so Chinese can flash briefly on slow machines. Text inside the AI chat log is marked `data-i18n-skip` so the user's and AI's own words are never altered.

### AI talking host (features 3–10)
Pipeline for every message (`lib/ai.mjs`):

```
message → content filter → (anime candidates from AniList) → language model
        → JSON {reply, emotion, remember} → content filter on the reply
        → speech (WAV) → browser: expression + play + vowel lip-sync
```

Design decisions:
- **Runs without any API key.** The default "demo" provider answers with simple rules and the demo voice is synthesised locally, so the feature always works in a demo or exam room with no internet.
- **Structured output.** The model is asked for JSON with an `emotion` from a fixed list. That drives the avatar's expression. If a model ignores the format, `parseModelReply` falls back to plain text and `guessEmotion` picks an expression.
- **Grounded recommendations.** The anime guide may only recommend titles from a candidate list fetched from AniList, so it can't invent shows. Adult and ecchi titles are filtered out. If AniList is unreachable, a clearly labelled offline list is used.
- **Keys stay local.** API keys are stored in `.data/ai.json` (git-ignored, file mode 600) and never returned to the browser. Environment variables `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` also work.
- **Failure is graceful.** If the AI service or voice fails, the demo answers instead and the reason is shown under the reply.
- **Any voice service becomes a WAV.** OpenAI and ElevenLabs audio is converted to 24 kHz mono WAV with FFmpeg, so the same lip-sync code works for every provider. ElevenLabs is asked for MP3 because that format is available on every plan. A saved API key is only reused for the same service, so switching from OpenAI to ElevenLabs never sends the OpenAI key to ElevenLabs.
- **Queue.** Replies are queued so the avatar never talks over itself.

### Phoneme lip-sync (feature 11)
The original mouth opened by loudness and its shape wobbled on a timer. `visemes.js` estimates which **vowel** is being said:

1. Take a 32 ms frame, downsample to about 12 kHz, apply pre-emphasis and a Hamming window.
2. Fit a 12th-order **linear prediction (LPC)** model with the Levinson–Durbin recursion. Its frequency response is a smooth envelope whose peaks are the formants.
3. F1 (jaw opening) and F2 (tongue front/back) give the vowel: high F2 means "i/e" (wide), low F2 means "o/u" (round), and high F1 means "a" (open).
4. Map the result to the runtime's mouth-form scale (−1 wide … +1 round) and scale opening by vowel.

LPC was chosen after a plain FFT peak-picker was tried and confused voice harmonics with formants at higher pitches. Tests check accuracy at 24, 44.1 and 48 kHz.

### Content filter (feature 8)
`lib/moderation.mjs` is deliberately simple and explainable: a word list (with common letter swaps like `3`→`e`), prompt-injection phrases, link removal and a length limit. It checks viewer messages before they reach the model, and the model's reply before it is spoken. Filtered messages are never sent to the AI service. Extra words can be added in the settings.

### Twitch co-host (feature 12)
Twitch chat is IRC over a WebSocket. The host logs in anonymously ("justinfan"), so no account or token is needed, and it **never sends messages**. Viewers must type `!ask question`; there's a per-viewer cooldown (60 s, moderators exempt), a global pace (default 20 s) and a queue of at most 3.

### MP4/GIF and web page export (features 16–17)
The browser can only record WebM. The server converts with FFmpeg (which the project already needed): H.264 + AAC with `+faststart` for phones and social apps, or a palette-optimised looping GIF that keeps transparency. The web page export zips a small player with the rig and built layers. The original source image is not included, so publishing the page doesn't publish the full-resolution original.

## Known limitations
- The demo AI is rule-based. Real conversations need an AI service (Ollama is a free, local option).
- The word-list filter can miss creative spellings (for example letters separated by spaces) and can block innocent words that match the list. It is a first line of defence, not full moderation.
- Vowel detection is a heuristic tuned on clear speech. Music, noise or several voices reduce accuracy; it can be switched off ("Phoneme lip-sync").
- The hand-gesture model must be downloaded once (`npm run setup:gestures`). It was not tested with a real camera during development.
- The Twitch co-host was tested against a simulated connection. Test it on a real channel before going live.
- The system voice uses `say` (macOS), Windows speech or `espeak-ng` (Linux). The Linux one must be installed separately.
- YouTube chat would need a Google API key and was left as future work.
- The bundled LivLiv characters are **non-commercial only**. Use your own art for anything commercial.

## Third-party services and licences
- RuiC-2D: MIT, © 2026 HRuiCcc. Bundled characters have their own licences (`characters/LICENSE.md`, `characters/CREDITS.md`).
- MediaPipe models and runtime: Apache 2.0.
- AniList API: free for non-commercial use, and for commercial apps earning under US$150 a month; currently limited to 30 requests per minute. Results are cached for 10 minutes.
- AI and voice providers (if you choose one) have their own terms and costs.
