// Where the app keeps its files.
//  ROOT - the program files (server, public/, tools/). Read-only in the desktop app.
//  HOME - the user's data: projects, exports, caches and AI settings. Defaults to ROOT
//         when running from the project folder; the desktop app sets RUIC_HOME to the
//         user's app-data folder (e.g. %APPDATA%\KoeChara) so data survives updates.
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const HOME = path.resolve(process.env.RUIC_HOME || ROOT);
export const PROJECTS = path.join(HOME, "projects");
export const EXPORTS = path.join(HOME, "exports");
export const CACHE = path.join(HOME, ".cache");
// FFmpeg: the desktop app bundles its own copy; otherwise use the one on PATH.
export const FFMPEG = process.env.RUIC_FFMPEG || "ffmpeg";
