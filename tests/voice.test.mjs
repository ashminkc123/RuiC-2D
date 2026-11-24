// Tests for the offline demo voice (lib/babble.mjs) and vowel lip-sync (public/visemes.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { synthesize, babbleWav, plan, SAMPLE_RATE } from "../lib/babble.mjs";
import { analyzeClip, classifyFormants, mouthFrom } from "../public/visemes.js";

test("babble voice produces a valid 16-bit mono WAV", () => {
  const wav = babbleWav("Hello there!");
  assert.equal(wav.toString("ascii", 0, 4), "RIFF");
  assert.equal(wav.toString("ascii", 8, 12), "WAVE");
  assert.equal(wav.readUInt16LE(22), 1, "mono");
  assert.equal(wav.readUInt32LE(24), SAMPLE_RATE);
  assert.equal(wav.readUInt16LE(34), 16, "16-bit");
  assert.equal(wav.readUInt32LE(40), wav.length - 44);
});

test("babble voice is deterministic and longer text takes longer", () => {
  const a = synthesize("Hi"),
    b = synthesize("Hi"),
    c = synthesize("Hi, this is a much longer sentence to say.");
  assert.deepEqual(a, b);
  assert.ok(c.length > a.length * 3);
});

test("babble voice is capped so very long replies stay short", () => {
  const long = synthesize("la ".repeat(2000), { maxSeconds: 10 });
  assert.ok(long.length / SAMPLE_RATE <= 10.6);
});

test("plan turns letters into syllables and punctuation into pauses", () => {
  const units = plan("Hi. 你好");
  assert.ok(units.some((u) => u.type === "pause" && u.end === "."));
  assert.equal(units.filter((u) => u.type === "vowel").length, 3); // i + two Chinese syllables
});

for (const rate of [24000, 44100, 48000]) {
  test(`vowel detection recognises a, i and u at ${rate} Hz`, () => {
    for (const [text, expected] of [
      ["aaaaaa", "a"],
      ["iiiiii", "i"],
      ["uuuuuu", "u"],
    ]) {
      const frames = analyzeClip(synthesize(text, { rate }), rate).filter((f) => f.vowel);
      const hits = frames.filter((f) => f.vowel === expected).length;
      assert.ok(hits / frames.length > 0.8, `${expected} at ${rate}: ${hits}/${frames.length}`);
    }
  });
}

test("rounded o is shaped rounder than a, and i wider than a", () => {
  const avg = (text) => {
    const f = analyzeClip(synthesize(text), SAMPLE_RATE).filter((x) => x.vowel);
    return f.reduce((s, x) => s + x.form, 0) / f.length;
  };
  const a = avg("aaaaaa"),
    o = avg("oooooo"),
    i = avg("iiiiii");
  assert.ok(o > a + 0.3, `o ${o} vs a ${a}`);
  assert.ok(i < a - 0.5, `i ${i} vs a ${a}`);
});

test("classifyFormants maps textbook formants to vowels", () => {
  assert.equal(classifyFormants(730, 1090).vowel, "a");
  assert.equal(classifyFormants(300, 2290).vowel, "i");
  assert.equal(classifyFormants(330, 870).vowel, "u");
  assert.equal(classifyFormants(570, 840).vowel, "o");
});

test("mouthFrom keeps silence closed and narrows close vowels", () => {
  assert.deepEqual(mouthFrom(0, { vowel: "a", openness: 1, form: 0 }), { mouthOpen: 0, mouthForm: 0 });
  const a = mouthFrom(0.8, { vowel: "a", openness: 1, form: 0 });
  const i = mouthFrom(0.8, { vowel: "i", openness: 0, form: -0.9 });
  assert.ok(a.mouthOpen > i.mouthOpen);
  assert.equal(i.mouthForm, -0.9);
});
