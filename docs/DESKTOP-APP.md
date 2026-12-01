# KoeChara desktop app (Windows)

KoeChara can be installed like any normal Windows program: run `KoeChara-Setup-<version>.exe`, then open **KoeChara** from the Start menu or the desktop shortcut. It opens in its own window with its own icon. Users don't need to install Node.js, Python or FFmpeg, because the installer includes them.

This was added after tutor feedback that the product should be an installable app rather than a tool started from the command line.

## Getting the installer

The installer must be built on Windows, so a GitHub Actions workflow builds it for you on a Windows machine in the cloud.

1. Push the project to your GitHub fork.
2. On GitHub, open **Actions → Desktop app (Windows) → Run workflow**. A build takes about 10–15 minutes.
3. When it finishes, open the run and download **KoeChara-Windows-installer** under **Artifacts**. It's a zip containing `KoeChara-Setup-0.5.0.exe`.
4. To publish a release instead, push a version tag: `git tag v0.5.0` then `git push --tags`. The installer is attached to a GitHub Release.

### Building on your own Windows PC (optional)
```
pip install uv
npm install
npm run dist:win
```
The installer appears in `dist-desktop\`. `npm run desktop` runs the app from source without building an installer.

## Installing
1. Run `KoeChara-Setup-0.5.0.exe`.
2. Windows may show **"Windows protected your PC"** because the installer isn't code-signed (signing certificates cost money). Click **More info → Run anyway**.
3. Choose where to install. It installs for the current user only, so no administrator rights are needed.
4. Open **KoeChara** from the Start menu or the desktop.

To uninstall, use **Settings → Apps → KoeChara → Uninstall**. Your characters and settings are kept (see below).

## How it works

| Part | What it does |
|---|---|
| `desktop/main.cjs` | Electron main process: splash screen, single-instance lock, starts the KoeChara server with Electron's built-in Node.js on a free port, opens the editor in an app window, menus, and stops the server on exit |
| `desktop/splash.html`, `desktop/icon.*` | Start-up screen and the app icon (original artwork) |
| `scripts/desktop/bundle.mjs` | Downloads a standalone Python 3.12 (via `uv`), installs Pillow, NumPy and OpenCV into it, and copies FFmpeg from the `ffmpeg-static` package |
| `scripts/desktop/smoke.mjs` | Start-up test: launches the app without showing it, checks that the character loads and that the bundled Python and FFmpeg work |
| `lib/paths.mjs` | Separates program files from user data (`RUIC_HOME`) and lets the app use its own FFmpeg (`RUIC_FFMPEG`) |
| `.github/workflows/desktop.yml` | Builds and tests the installer on Windows |

**Where data is stored.** The program files are read-only. Projects, exports, AI settings, memory and logs are kept in `%APPDATA%\KoeChara`, so they survive updates and reinstalling. The first time the app opens, it copies the sample characters there. **File → Open data folder** opens it, and **Help → Open log folder** shows the server log if something goes wrong.

**Security and privacy.**
- The window runs with context isolation, no Node.js in web pages, and the Chromium sandbox.
- Camera and microphone permission is granted only to KoeChara's own local pages.
- Links to other websites (AniList, GitHub) open in the normal browser, not inside the app.
- Python and FFmpeg run without popping up console windows.

**Graphics.** The character is drawn with WebGL 2. If a computer's graphics driver doesn't provide it (old or blocked drivers, remote desktops), the app automatically restarts once in software-rendering mode instead of showing an empty canvas.

## Testing done
| Check | Result |
|---|---|
| Run from source (`npm run desktop`) on Linux: character loads, Python export and FFmpeg voice import work, samples copied to the data folder | Pass |
| Packaged app (electron-builder, Linux build) with bundled Python 3.12 + OpenCV and bundled FFmpeg: same checks | Pass |
| No WebGL available: the app restarts in software-rendering mode and loads normally | Pass |
| Windows build from Linux: app packaged as `KoeChara.exe` with all files; the final installer step needs Windows (or Wine), so it runs on GitHub's Windows machine | Packaging passes |
| Windows installer built and start-up tested on GitHub's Windows machine | Runs on every build (see Actions) |
| Install and use on a real Windows PC | **To do: test on your laptop** |

## Limitations and future work
- **Size.** The installer is large (a few hundred MB) because it includes Python, OpenCV and FFmpeg.
- **Not code-signed,** so Windows shows a warning the first time it runs.
- **No automatic updates yet.** electron-builder supports them through GitHub Releases, which could be added later.
- **The bundled FFmpeg is GPL-licensed.** Its licence file is included in `resources\ffmpeg`. Anyone redistributing the installer must keep it there and make the FFmpeg source available on request.
- **Windows only.** macOS and Linux users can still run KoeChara from the project folder.
