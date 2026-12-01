# Test report

## Automated tests
Run with `npm test` (and `npm run check` for a syntax check of every script). GitHub Actions runs both on Linux and Windows for every push (`.github/workflows/ci.yml`).

| File | What it covers | Tests |
| --- | --- | --- |
| `tests/server.test.mjs`, `tests/psd.test.mjs` | Original tests: Python handling, crashes, PSD import | 6 |
| `tests/voice.test.mjs` | Demo voice WAV format and length; vowel detection at 24/44.1/48 kHz; mouth shapes | 12 |
| `tests/moderation.test.mjs` | Allowed messages, slurs/explicit words incl. leetspeak, prompt injection, links, length, custom words | 7 |
| `tests/twitch.test.mjs` | IRC parsing, tag unescaping, `!ask` trigger, cooldowns, anonymous read-only connection | 7 |
| `tests/anime.test.mjs` | Mood → genre, "like X" title detection, AniList recommendations (mocked), adult/ecchi filtering, offline fallback | 5 |
| `tests/ai.test.mjs` | JSON parsing, emotion fallback, prompts, demo brain, key masking, memory, filtering before the model, OpenAI and Anthropic request formats, ElevenLabs voice request and fallback, keys not reused across services, failure fallback, unsafe output replaced | 14 |
| `tests/ui-logic.test.mjs` | Hotkey mapping, gesture debounce, every emotion/gesture maps to a real expression | 3 |
| `tests/convert.test.mjs` | MP4/GIF settings; real FFmpeg conversion of a transparent VP9 clip with pixel checks | 3 |
| `tests/i18n.test.mjs` | Phrase/fragment/pattern translation, Chinese mode unchanged, keyed strings, every phrase in the editor HTML translated | 5 |
| `tests/api.test.mjs` | Real server: keys never returned, chat + WAV, origin check, memory delete, web export contents, MP4 upload conversion, static files | 7 |
| `tests/paths.test.mjs` | User data kept outside the program folder for the desktop app | 2 |
| **Total** | | **69 passing** |

**Bugs found by these tests and fixed during development:**
- Vowel detection failed at 44.1 kHz because of fractional sample indexes.
- Anime recommendations could return fewer than three titles after filtering.
- The filter turned "!!!" into letters.
- The conversion test's own sample clip had no alpha channel.

## Browser end-to-end checks (headless Chrome)
These were scripted with Playwright against the running app (results from 24 Nov 2026):

| Check | Result |
| --- | --- |
| Hotkeys 2 / 8 / Q / 0 / ? (smile, sad, nod, neutral, help dialog) | Pass |
| Eyes follow the mouse (gazeX 0.75 with the pointer at top right) | Pass |
| Live panel shows the hand-gesture section and setup hint | Pass |
| Guided tour opens, arrow keys move, Esc closes | Pass |
| Export dialog lists MP4, GIF and web page options | Pass |
| Record → MP4 (H.264 1080×1080 + AAC) and GIF (540×540) downloaded with English file names | Pass |
| AI host: reply, expression change, voice plays, mouth shape varies with vowels | Pass |
| No Chinese text left in the English interface (all panels and dialogs crawled) | Pass |
| Chinese mode still shows the original text | Pass |
| Exported web page runs from a plain static server (`python3 -m http.server`) | Pass |
| Accessibility (axe-core, WCAG 2 A/AA + best practice): editor, AI host, Live, home, share page | 0 violations (original: 2) |
| Desktop app from source and packaged (Linux build with bundled Python 3.12 + OpenCV and FFmpeg): character loads, Python export and FFmpeg voice import work, samples copied to the data folder | Pass |
| Desktop app without WebGL: restarts in software-rendering mode and loads | Pass |

## Not tested automatically. Test these by hand before the demo
| Feature | Why | How to test |
| --- | --- | --- |
| Real AI services (OpenAI, Anthropic, Ollama) | Needs keys / internet; request formats are covered by mocked tests | Add a key or run Ollama; ask 5 questions; check emotions and the anime guide |
| AniList live data | No internet in the build environment; parsing is covered by mocked tests | Ask the anime guide for "something like Frieren" |
| Computer's built-in voice | Not installed in the build environment | Choose it in AI settings on Windows/macOS |
| ElevenLabs with a real key | Needs a key and internet; request format covered by a mocked test | Paste your key, pick a voice ID, say hello; check the mouth matches the voice |
| Hand gestures with a real camera | Needs a camera and the downloaded model | `npm run setup:gestures`, Live → camera → gestures |
| Twitch co-host on a real channel | Network-dependent; protocol covered by a simulated socket | Connect to your channel, type `!ask hello` from another account |
| Windows launcher | Built on Linux | Double-click on a Windows PC without the app running |
| Windows desktop installer | The final installer step only runs on Windows; it is built and start-up tested by GitHub Actions | Run the workflow, download the installer, install it, chat with the character, export an MP4, uninstall and reinstall (projects should remain) |
| Microphone vowel lip-sync | Needs a microphone | Live → microphone → say "aaa", "eee", "ooo" |

Record the results of these manual tests here (date, pass/fail, notes) for the final report.
