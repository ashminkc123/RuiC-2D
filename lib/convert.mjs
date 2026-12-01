// Convert a recorded WebM animation into formats that phones and social apps accept.
//
//   mp4 - H.264 + AAC, works on TikTok, Instagram, YouTube Shorts and most phones.
//         MP4 has no transparency, so transparent recordings are placed on a colour.
//   gif - looping, silent, 15 fps, 540 px. Keeps simple (1-bit) transparency.
//
// Uses FFmpeg, which the project already requires for importing voice clips.

import { spawn } from "node:child_process";
import { FFMPEG } from "./paths.mjs";

export const FORMATS = ["mp4", "gif"];
const BACKGROUNDS = { transparent: "#151b27", dark: "#151b27", green: "#00b140", white: "#f1f2f5" };

function ffmpeg(args, timeout = 300000) {
  return new Promise((resolve, reject) => {
    const child = spawn(FFMPEG, ["-v", "error", "-y", ...args], { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
    let err = "";
    const timer = setTimeout(() => child.kill(), timeout);
    child.stderr.on("data", (d) => (err += d));
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(Error(e.code === "ENOENT" ? "FFmpeg is not installed" : e.message));
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      code === 0 ? resolve() : reject(Error("FFmpeg conversion failed: " + err.trim().split("\n").pop()));
    });
  });
}

export function conversionArgs(input, output, format, { background = "transparent", maxGifSeconds = 15 } = {}) {
  // Decode with libvpx so the WebM's alpha channel is kept.
  const decode = ["-c:v", "libvpx-vp9", "-i", input];
  if (format === "mp4") {
    const color = BACKGROUNDS[background] || BACKGROUNDS.dark;
    return [
      ...decode,
      "-f", "lavfi", "-i", `color=c=${color}:s=1080x1080:r=30`,
      "-filter_complex", "[1:v][0:v]overlay=shortest=1:format=auto,format=yuv420p[v]",
      "-map", "[v]", "-map", "0:a?",
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
      "-c:a", "aac", "-b:a", "160k",
      "-movflags", "+faststart",
      output,
    ];
  }
  if (format === "gif") {
    const transparent = background === "transparent" || !BACKGROUNDS[background];
    const scaled = transparent ? "[s]" : "[fg]";
    const fill = transparent ? "" : `[1:v][fg]overlay=shortest=1[s];`;
    const pre = transparent ? [] : ["-f", "lavfi", "-i", `color=c=${BACKGROUNDS[background]}:s=540x540:r=15`];
    return [
      "-t", String(maxGifSeconds),
      ...decode,
      ...pre,
      "-filter_complex",
      `[0:v]fps=15,scale=540:540:flags=lanczos${scaled};${fill}[s]split[a][b];[a]palettegen=reserve_transparent=${transparent ? 1 : 0}:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4${transparent ? ":alpha_threshold=128" : ""}`,
      "-loop", "0",
      output,
    ];
  }
  throw Error("Unknown export format");
}

export async function convertRecording(input, output, format, options = {}) {
  if (!FORMATS.includes(format)) throw Error("Unknown export format");
  try {
    await ffmpeg(conversionArgs(input, output, format, options));
  } catch (error) {
    // VP8 recordings (some browsers) need the VP8 decoder instead.
    const args = conversionArgs(input, output, format, options).map((a) => (a === "libvpx-vp9" ? "libvpx" : a));
    try {
      await ffmpeg(args);
    } catch {
      throw error;
    }
  }
  return output;
}
