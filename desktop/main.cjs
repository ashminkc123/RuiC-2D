// KoeChara desktop app (Electron).
//
// What it does:
//  1. Shows a small "Starting KoeChara…" window.
//  2. Copies the sample characters into the user's data folder the first time
//     (%APPDATA%\KoeChara on Windows), so projects and settings survive updates.
//  3. Starts the existing KoeChara server (server.mjs) with Electron's built-in Node.js,
//     pointing it at the bundled Python and FFmpeg when they are present.
//  4. Opens the editor in its own window. Camera and microphone are allowed only for
//     KoeChara's own pages; other links open in the normal web browser.
//  5. Stops the server when the window is closed.
//
// Run from the project folder with `npm run desktop`; build the Windows installer
// with `npm run dist:win` (see docs/DESKTOP-APP.md).

const { app, BrowserWindow, Menu, dialog, shell, session } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");

const APP_NAME = "KoeChara";
app.setName(APP_NAME);
if (process.platform === "win32") app.setAppUserModelId("au.edu.win.koechara");

const ROOT = path.resolve(__dirname, "..");
const HOME = process.env.RUIC_HOME || app.getPath("userData");
const LOGS = path.join(HOME, "logs");
const SMOKE = process.env.KOECHARA_SMOKE === "1"; // automated start-up test
// Computers without working WebGL (no graphics card, blocked driver): render in software.
// Turned on automatically by a restart with --software-gl when WebGL is missing.
const SOFTWARE_GL = process.env.KOECHARA_SOFTWARE_GL === "1" || process.argv.includes("--software-gl");
if (SOFTWARE_GL) {
  app.commandLine.appendSwitch("use-gl", "angle");
  app.commandLine.appendSwitch("use-angle", "swiftshader");
  app.commandLine.appendSwitch("enable-unsafe-swiftshader");
}

let server = null,
  serverLog = "",
  mainWindow = null,
  splash = null,
  port = 0,
  quitting = false;

// ---------- helpers ----------
function bundled(...parts) {
  // Packaged: resources/<parts>. From source: desktop/build/<parts> (created by the build scripts).
  const candidates = [path.join(process.resourcesPath || "", ...parts), path.join(__dirname, "build", ...parts)];
  return candidates.find((p) => p && fs.existsSync(p)) || null;
}

function pythonPath() {
  if (process.env.YOUXING_PYTHON) return process.env.YOUXING_PYTHON;
  return bundled("python", process.platform === "win32" ? "python.exe" : path.join("bin", "python3"));
}

function ffmpegPath() {
  if (process.env.RUIC_FFMPEG) return process.env.RUIC_FFMPEG;
  const exe = process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg";
  return bundled("ffmpeg", exe);
}

function freePort(preferred) {
  const tryPort = (p) =>
    new Promise((resolve) => {
      const s = net.createServer();
      s.once("error", () => resolve(null));
      s.listen(p, "127.0.0.1", () => {
        const { port: got } = s.address();
        s.close(() => resolve(got));
      });
    });
  return tryPort(preferred).then((p) => p ?? tryPort(0));
}

// First run: give the user the sample characters to play with.
function prepareDataFolder() {
  fs.mkdirSync(path.join(HOME, "projects"), { recursive: true });
  fs.mkdirSync(LOGS, { recursive: true });
  const marker = path.join(HOME, ".samples-copied");
  if (fs.existsSync(marker)) return;
  const samples = path.join(ROOT, "projects");
  if (fs.existsSync(samples))
    for (const name of fs.readdirSync(samples)) {
      const dest = path.join(HOME, "projects", name);
      if (!fs.existsSync(dest)) fs.cpSync(path.join(samples, name), dest, { recursive: true });
    }
  fs.writeFileSync(marker, new Date().toISOString());
}

function startServer() {
  return new Promise((resolve, reject) => {
    const env = {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      YOUXING_PORT: String(port),
      RUIC_HOME: HOME,
    };
    const py = pythonPath(),
      ff = ffmpegPath();
    if (py) env.YOUXING_PYTHON = py;
    if (ff) env.RUIC_FFMPEG = ff;
    server = spawn(process.execPath, [path.join(ROOT, "server.mjs")], {
      cwd: ROOT,
      env,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    const logFile = fs.createWriteStream(path.join(LOGS, "server.log"), { flags: "a" });
    logFile.write(`\n--- ${new Date().toISOString()} port ${port} python ${py || "(system)"} ffmpeg ${ff || "(PATH)"}\n`);
    const timer = setTimeout(() => reject(Error("The KoeChara server took too long to start.")), 30000);
    const onData = (chunk) => {
      const text = chunk.toString();
      serverLog = (serverLog + text).slice(-4000);
      logFile.write(text);
      if (text.includes("RuiC-2D http://")) {
        clearTimeout(timer);
        resolve();
      }
    };
    server.stdout.on("data", onData);
    server.stderr.on("data", onData);
    server.on("exit", (code) => {
      clearTimeout(timer);
      server = null;
      if (!quitting) {
        reject(Error(`The KoeChara server stopped (code ${code}).`));
        if (mainWindow) showServerError(`The KoeChara server stopped unexpectedly (code ${code}).`);
      }
    });
  });
}

function stopServer() {
  quitting = true;
  if (server) {
    try {
      server.kill();
    } catch {}
    server = null;
  }
}

function showServerError(message) {
  const choice = dialog.showMessageBoxSync({
    type: "error",
    title: APP_NAME,
    message,
    detail: serverLog.slice(-1500) || "No details were logged.",
    buttons: ["Open log folder", "Quit"],
    defaultId: 1,
  });
  if (choice === 0) shell.openPath(LOGS);
  app.quit();
}

// ---------- windows ----------
function createSplash() {
  splash = new BrowserWindow({
    width: 420,
    height: 260,
    frame: false,
    resizable: false,
    show: false,
    backgroundColor: "#181b23",
    icon: path.join(__dirname, "icon.png"),
  });
  splash.loadFile(path.join(__dirname, "splash.html"));
  splash.once("ready-to-show", () => !SMOKE && splash.show());
}

function isOurs(url) {
  try {
    const u = new URL(url);
    return u.hostname === "127.0.0.1" && Number(u.port) === port;
  } catch {
    return false;
  }
}

function createMainWindow() {
  const origin = `http://127.0.0.1:${port}`;
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    show: false,
    title: APP_NAME,
    backgroundColor: "#181b23",
    icon: path.join(__dirname, "icon.png"),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  // Keep the window title as the product name.
  mainWindow.on("page-title-updated", (e) => {
    e.preventDefault();
    mainWindow.setTitle(APP_NAME);
  });
  // Pop-ups: KoeChara's own pages (e.g. the OBS output, share preview) open in a new
  // app window; everything else (AniList, GitHub…) opens in the user's browser.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isOurs(url)) return { action: "allow", overrideBrowserWindowOptions: { icon: path.join(__dirname, "icon.png") } };
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (e, url) => {
    if (!isOurs(url)) {
      e.preventDefault();
      if (/^https?:\/\//.test(url)) shell.openExternal(url);
    }
  });
  mainWindow.once("ready-to-show", () => {
    splash?.destroy();
    splash = null;
    if (!SMOKE || process.env.KOECHARA_SHOT) mainWindow.show();
  });
  mainWindow.on("closed", () => (mainWindow = null));
  // The character is drawn with WebGL 2. If the graphics driver can't provide it,
  // restart once in software-rendering mode instead of showing an empty canvas.
  mainWindow.webContents.once("did-finish-load", async () => {
    if (SMOKE || SOFTWARE_GL) return;
    const webgl = await mainWindow.webContents
      .executeJavaScript("!!document.createElement('canvas').getContext('webgl2')")
      .catch(() => true);
    if (!webgl) {
      stopServer();
      app.relaunch({ args: [...process.argv.slice(1), "--software-gl"] });
      app.exit(0);
    }
  });
  mainWindow.loadURL(origin + "/?editor");
  return mainWindow;
}

// Camera and microphone only for KoeChara's own pages.
function setPermissions() {
  const allowed = new Set(["media", "clipboard-sanitized-write", "fullscreen"]);
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
    callback(allowed.has(permission) && isOurs(details.requestingUrl || wc.getURL()));
  });
  session.defaultSession.setPermissionCheckHandler((wc, permission, origin) => allowed.has(permission) && isOurs(origin));
}

function buildMenu() {
  const template = [
    ...(process.platform === "darwin" ? [{ role: "appMenu" }] : []),
    {
      label: "File",
      submenu: [
        { label: "Open data folder", click: () => shell.openPath(HOME) },
        { label: "Open exports folder", click: () => shell.openPath(path.join(HOME, "exports")) },
        { type: "separator" },
        process.platform === "darwin" ? { role: "close" } : { role: "quit" },
      ],
    },
    { role: "editMenu" },
    {
      label: "View",
      submenu: [
        { role: "reload" },
        { role: "toggleDevTools" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    {
      label: "Help",
      submenu: [
        { label: "User manual", click: () => shell.openPath(path.join(ROOT, "docs", "USER-MANUAL.md")) },
        { label: "Open log folder", click: () => shell.openPath(LOGS) },
        { type: "separator" },
        {
          label: `About ${APP_NAME}`,
          click: () =>
            dialog.showMessageBox({
              type: "info",
              title: `About ${APP_NAME}`,
              message: `${APP_NAME} ${app.getVersion()}`,
              detail:
                "An AI talking anime character companion.\n\n" +
                "Built on RuiC-2D by HRuiCcc (MIT licence). Character art in the sample library has its own licence: see characters/LICENSE.md.\n\n" +
                `Your data is stored in:\n${HOME}`,
            }),
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---------- start-up ----------
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    buildMenu();
    createSplash();
    try {
      prepareDataFolder();
      port = await freePort(Number(process.env.YOUXING_PORT) || 8796);
      setPermissions();
      await startServer();
      const win = createMainWindow();
      if (SMOKE) {
        win.webContents.on("console-message", (e) => {
          const level = e.level ?? "";
          if (level === "error" || level === "warning" || level === 3 || level === 2) console.log("[page]", e.message);
        });
        win.webContents.once("did-finish-load", async () => {
          await new Promise((r) => setTimeout(r, 4000));
          const ok = await win.webContents.executeJavaScript(
            "!!(window.__studio && window.__studio.state.project && window.__studio.avatar)",
          );
          // Exercise the bundled tools: Python (web-page export) and FFmpeg (voice import).
          const tools = await win.webContents.executeJavaScript(`(async () => {
            const py = await fetch("/api/projects/da-fei-yu-1/export-web", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
            const wav = await (await fetch("/demo-voice.wav")).blob();
            const ff = await fetch("/api/projects/da-fei-yu-1/audio", { method: "POST", body: wav });
            const detail = async (r) => (r.ok ? undefined : (await r.text()).slice(0, 1500));
            return { python: py.ok, ffmpeg: ff.ok, pythonError: await detail(py), ffmpegError: await detail(ff) };
          })()`);
          const info = await win.webContents.executeJavaScript(
            "JSON.stringify({project: window.__studio?.state.project?.name, lang: window.I18N?.lang})",
          );
          const pass = ok && tools.python && tools.ffmpeg;
          console.log(`SMOKE ${pass ? "OK" : "FAIL"} ${info} tools=${JSON.stringify(tools)} python=${pythonPath() || "system"} ffmpeg=${ffmpegPath() || "PATH"} home=${HOME}`);
          if (process.env.KOECHARA_SHOT) {
            await win.webContents.executeJavaScript('document.querySelector(\'[data-tour="skip"]\')?.click()');
            await new Promise((r) => setTimeout(r, 2500));
            fs.writeFileSync(process.env.KOECHARA_SHOT, (await win.webContents.capturePage()).toPNG());
          }
          stopServer();
          app.exit(pass ? 0 : 1);
        });
      }
    } catch (error) {
      splash?.destroy();
      if (SMOKE) {
        console.log("SMOKE FAIL " + error.message + "\n" + serverLog);
        app.exit(1);
      } else showServerError(error.message);
    }
  });

  app.on("window-all-closed", () => {
    stopServer();
    app.quit();
  });
  app.on("before-quit", stopServer);
}
