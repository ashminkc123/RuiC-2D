# KoeChara user manual

KoeChara turns one picture of an anime character into an animated companion that blinks, talks and chats with you using AI. Everything runs on your own computer. It is built on the open-source RuiC-2D editor.

## 1. Install and start

**Windows (recommended):** run `KoeChara-Setup-<version>.exe`, then open **KoeChara** from the Start menu. If Windows shows "Windows protected your PC", click **More info → Run anyway** (the installer isn't code-signed). Nothing else needs installing. Your characters and settings are kept in `%APPDATA%\KoeChara` (**File → Open data folder**).

**From the source code (any system).** You need:
- **Node.js 20+** (https://nodejs.org)
- **Python 3.10+** (Windows: tick "Add Python to PATH" when installing)
- **FFmpeg**, for importing voice clips and exporting MP4/GIF. Install it with `winget install Gyan.FFmpeg` on Windows, `brew install ffmpeg` on macOS, or `sudo apt install ffmpeg` on Linux.
- Chrome or Edge.

Start it:
- **Windows:** double-click `Start RuiC-2D (Windows).bat`.
- **macOS:** double-click `启动RuiC-2D.command`.
- **Any system:** in the project folder run `npm run setup` once, then `npm start`, and open http://127.0.0.1:8796.

The first time you open the editor, a short guided tour shows you around. You can replay it from **Help → Take the tour**.

**Language:** use the **English / 中文** menu in the top bar.

## 2. Make an avatar
1. On the home page, click **Choose an image** (or drag one in). A clear, front-facing character works best. Layered PSD files are supported with **Import layered PSD**.
2. Faces are found automatically. If the picture is an illustration that isn't recognised, click the **left eye, right eye and mouth** when asked.
3. Click **Make animated avatar**. After a few seconds you can play it.

Fine-tune parts in the **Parts** list on the left. Each part has **Motion**, **Rig** and **Advanced** tabs on the right. Click **Save** (Ctrl/⌘+S) when you're done.

## 3. Make it talk
Open the **Voice / lip-sync** tab on the right:
- **Import voice** to load a WAV, MP3 or M4A file, then press play. The mouth follows the volume and, with **Phoneme lip-sync** on, the vowel shapes (a, i, u, e, o).
- **Lip-sync sensitivity** helps with quiet recordings.

## 4. Chat with the AI host
Open the **AI host** tab:
1. Pick a **personality**: Cheerful idol, Sarcastic cat, Anime guide, Study buddy, or Custom (write your own).
2. Type a message and press **Enter**. The avatar replies out loud, lip-syncs, and changes expression to match its mood.
3. Each reply has **Replay** and **Record as video** (saves an MP4).

**Anime guide:** ask things like "something cosy like Frieren" or "a funny sports anime". Recommendations come from the AniList database and the titles link to their AniList pages. If you're offline, it uses a small built-in list and says so.

**Memory:** the host can remember facts such as your name. You can see everything it remembers in the **Memory** section and delete it with **Forget everything**, or switch memory off.

**AI and voice settings:** the default **Demo** works offline with no setup. For real conversations, choose one of:
- **Ollama (local, free):** install from https://ollama.com, run `ollama pull llama3.2`, then pick Ollama. Nothing leaves your computer.
- **OpenAI** or **Anthropic Claude:** paste your API key. It's stored only on this computer and never shown again. These services charge per use.
- **Other OpenAI-compatible:** enter the base URL and model of any compatible server (LM Studio, OpenRouter and others).

Voices:
- **Demo babble:** offline, cute game-style gibberish (not real words).
- **Computer's built-in voice:** offline, real words. Linux needs `espeak-ng`.
- **OpenAI voices:** needs an OpenAI key.
- **ElevenLabs:** the most natural voices, with thousands to choose from.
  1. Get an API key from your ElevenLabs account (Profile → API keys) and paste it in.
  2. Optionally, paste a **Voice ID** from the ElevenLabs Voice Library (Voices → ⋯ → Copy voice ID). An anime-style or your own cloned voice works well.
  3. Leave **Voice model** as `eleven_multilingual_v2` (supports English and Chinese), or use `eleven_flash_v2_5` for faster, cheaper replies.

  ElevenLabs charges per character, and the free plan has a monthly character limit. If a voice service fails (wrong key, no credit, no internet), the host uses the demo voice and shows why under the reply.

> **Privacy:** with OpenAI, Anthropic or another online service, your messages and remembered facts are sent to that company. Don't share private information.

## 5. Go live
Open **Live** in the top bar:
- **Microphone lip-sync:** talk and the mouth moves.
- **Camera expressions & head turns:** face the camera and click **Calibrate**.
- **Hand gestures:** with the camera on, tick **Use hand gestures**. 👍 smile + nod · ✌️ wink · ✋ smile + sway · 🤟 shy · ☝️ surprised · 👎 sad · ✊ angry. The first time, run `npm run setup:gestures` in the project folder to download the model (~8 MB).
- **Output to OBS:** click **Copy address**, then in OBS add a **Browser** source with that address (1080 × 1080). Keep the editor open.

### Keyboard shortcuts (press `?` to see them)
| Keys | Action |
| --- | --- |
| 1–9 | Neutral, smile, surprised, wink, half-lidded, eyes closed, shy, sad, angry |
| 0 or Esc | Back to neutral |
| Q / W / E / R | Nod / shake head / tilt head / body sway |
| B | Blink |
| Space | Play / pause |
| Ctrl/⌘ + S, Ctrl/⌘ + Z | Save, undo |

**Eyes follow the mouse** is a tick box in the Voice and Live panels.

### Twitch chat co-host
In the **AI host** tab, under **Stream chat co-host**, enter your channel name and click **Connect**. Viewers type `!ask your question` and the host answers out loud. It only reads chat and never posts. Each viewer can ask once a minute, and answers are spaced out (20 s by default).

## 6. Export
Click **Export**:
| Option | Use it for |
| --- | --- |
| Editable character package `.yxavatar` | Keep editing later or move to another computer |
| Mesh Avatar `.mavatar` | Other Mesh Avatar players |
| Transparent PNG | A still image |
| WebM animation + voice | Video editors (keeps transparency) |
| MP4 video + voice | TikTok, Instagram, YouTube Shorts, phones |
| Animated GIF | Chats and websites (looping, silent, up to 15 s) |
| Shareable web page (.zip) | A link anyone can open: unzip and drag the folder onto https://app.netlify.com/drop, or upload to GitHub Pages or itch.io |

## 7. Troubleshooting
| Problem | Fix |
| --- | --- |
| "Missing Python image libraries" | Run `npm run setup` in the project folder |
| Voice import or MP4/GIF fails | Install FFmpeg and restart |
| Port 8796 in use | The editor is probably already open; or set `YOUXING_PORT` to another number |
| AI host says the service failed | Check the API key, model name and internet; Ollama must be running |
| No gesture options | Run `npm run setup:gestures`, then reload |
| Twitch won't connect | Check the channel name; some networks block WebSockets |
