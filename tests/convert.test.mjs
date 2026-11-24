// Tests for MP4 / GIF export (lib/convert.mjs). Uses FFmpeg; skipped if it isn't installed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { convertRecording, conversionArgs } from "../lib/convert.mjs";

const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;

test("MP4 settings: H.264 + AAC, phone-friendly pixel format, fast start", () => {
  const a = conversionArgs("in.webm", "out.mp4", "mp4", { background: "green" }).join(" ");
  assert.match(a, /-c:v libx264/);
  assert.match(a, /-c:a aac/);
  assert.match(a, /format=yuv420p/);
  assert.match(a, /\+faststart/);
  assert.match(a, /color=c=#00b140/);
});

test("GIF settings: palette, loop forever, length limit, transparency when transparent", () => {
  const a = conversionArgs("in.webm", "out.gif", "gif", { background: "transparent" }).join(" ");
  assert.match(a, /palettegen=reserve_transparent=1/);
  assert.match(a, /-loop 0/);
  assert.match(a, /^-t 15 /);
  const b = conversionArgs("in.webm", "out.gif", "gif", { background: "white" }).join(" ");
  assert.match(b, /reserve_transparent=0/);
  assert.throws(() => conversionArgs("a", "b", "avi"), /Unknown export format/);
});

test("converts a transparent WebM with audio to MP4 and GIF", { skip: !hasFfmpeg && "FFmpeg not installed" }, async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "ruic-conv-"));
  try {
    const webm = path.join(dir, "in.webm");
    // 1 s test clip like MediaRecorder makes: VP9 with alpha (a blue square moving
    // over a fully transparent background) plus a tone.
    const made = spawnSync("ffmpeg", [
      "-v", "error", "-y",
      "-f", "lavfi", "-i", "color=c=black@0:s=1080x1080:r=30:d=1,format=yuva420p",
      "-f", "lavfi", "-i", "color=c=blue:s=200x200:r=30:d=1,format=yuva420p",
      "-f", "lavfi", "-i", "sine=frequency=440:duration=1",
      "-filter_complex", "[0:v][1:v]overlay=x=100+t*400:y=400:format=auto[v]",
      "-map", "[v]", "-map", "2:a",
      "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-c:a", "libopus", "-shortest", webm,
    ]);
    if (made.status !== 0) return; // encoder not available in this FFmpeg build
    // Read one RGBA pixel from a given frame of a converted file.
    const pixel = (file, frame, x, y) =>
      [...spawnSync("ffmpeg", ["-v", "error", "-i", file, "-vf", `select=eq(n\\,${frame}),format=rgba,crop=1:1:${x}:${y}`, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgba", "-"]).stdout];
    for (const format of ["mp4", "gif"]) {
      const out = path.join(dir, "out." + format);
      await convertRecording(webm, out, format, { background: "transparent" });
      const probe = spawnSync("ffprobe", ["-v", "error", "-show_streams", "-of", "json", out], { encoding: "utf8" });
      const streams = JSON.parse(probe.stdout).streams;
      if (format === "mp4") {
        assert.equal(streams.find((s) => s.codec_type === "video").codec_name, "h264");
        assert.equal(streams.find((s) => s.codec_type === "audio").codec_name, "aac");
        // Transparent areas are placed on the dark background; the square stays blue.
        const bg = pixel(out, 10, 10, 10),
          box = pixel(out, 10, 300, 500);
        assert.ok(bg[2] < 60 && bg[0] < 40, "dark background " + bg);
        assert.ok(box[2] > 200 && box[0] < 40, "blue square " + box);
      } else {
        assert.equal(streams[0].codec_name, "gif");
        assert.equal(streams[0].width, 540);
        // Transparency is kept: corner see-through, square opaque.
        assert.equal(pixel(out, 5, 5, 5)[3], 0);
        assert.equal(pixel(out, 5, 160, 250)[3], 255);
      }
    }
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
