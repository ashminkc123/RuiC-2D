// Offline "demo voice": turns text into cute, game-style babble speech (similar to the
// "animalese" voices in some video games). It needs no internet, no API key and no
// installed speech engine, so the AI host can always be demonstrated.
//
// How it works: every letter becomes a tiny syllable. Vowels are made with a simple
// source-filter model (a buzzing pulse at the voice pitch, shaped by two or three
// resonant filters at the vowel's formant frequencies), so the mouth-shape detector
// in public/visemes.js can see real "a", "i", "o" sounds in the audio.

export const SAMPLE_RATE = 24000;

// Approximate formant frequencies (Hz) for adult vowels: [F1, F2, F3].
export const FORMANTS = {
  a: [730, 1090, 2440],
  e: [530, 1840, 2480],
  i: [300, 2290, 3010],
  o: [570, 840, 2410],
  u: [330, 900, 2240],
  "@": [500, 1500, 2500], // neutral "schwa" for consonants
};

function resonator(freq, bandwidth, rate) {
  const r = Math.exp((-Math.PI * bandwidth) / rate);
  const b1 = 2 * r * Math.cos((2 * Math.PI * freq) / rate),
    b2 = -r * r,
    gain = 1 - r;
  let y1 = 0,
    y2 = 0;
  return (x) => {
    const y = gain * x + b1 * y1 + b2 * y2;
    y2 = y1;
    y1 = y;
    return y;
  };
}

// Deterministic pseudo-random numbers so the same text always sounds the same (testable).
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function hash(text) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  return h >>> 0;
}

// Split text into syllable "units": vowel sounds, consonant clicks and pauses.
export function plan(text) {
  const units = [];
  const vowels = "aeiou";
  for (const ch of String(text || "").toLowerCase()) {
    if (vowels.includes(ch)) units.push({ type: "vowel", vowel: ch, dur: 0.085 });
    else if (ch === "y") units.push({ type: "vowel", vowel: "i", dur: 0.07 });
    else if (/[a-z]/.test(ch)) units.push({ type: "consonant", vowel: "@", dur: 0.05 });
    else if (/[㐀-鿿]/.test(ch)) {
      // Chinese characters: one syllable each, vowel chosen from the character code.
      units.push({ type: "consonant", vowel: "@", dur: 0.03 });
      units.push({ type: "vowel", vowel: vowels[ch.codePointAt(0) % 5], dur: 0.12 });
    } else if (/[0-9]/.test(ch)) units.push({ type: "vowel", vowel: "e", dur: 0.09 });
    else if (/[.!?。！？]/.test(ch)) units.push({ type: "pause", dur: 0.22, end: ch });
    else if (/[,;:，；：、]/.test(ch)) units.push({ type: "pause", dur: 0.12 });
    else if (/\s/.test(ch)) units.push({ type: "pause", dur: 0.045 });
  }
  // Merge runs of pauses.
  return units.filter((u, i) => !(u.type === "pause" && units[i - 1]?.type === "pause" && !u.end));
}

// Returns Float32Array samples in [-1, 1].
export function synthesize(text, { pitch = 1, maxSeconds = 16, rate = SAMPLE_RATE } = {}) {
  let units = plan(text);
  const total = units.reduce((s, u) => s + u.dur, 0);
  const speed = total > maxSeconds ? total / maxSeconds : 1;
  const random = rng(hash(text));
  const out = new Float32Array(Math.ceil(((total / speed) + 0.25) * rate));
  let pos = Math.floor(0.08 * rate);
  let phase = 0;
  const base = 185 * pitch;
  // Find whether each unit is in a question (rising pitch at the end).
  let question = false;
  for (let i = units.length - 1; i >= 0; i--) {
    if (units[i].end) question = /[?？]/.test(units[i].end);
    units[i].question = question;
  }
  units.forEach((u, index) => {
    const n = Math.floor((u.dur / speed) * rate);
    if (u.type === "pause") {
      pos += n;
      return;
    }
    const [f1, f2, f3] = FORMANTS[u.vowel];
    const filters = [resonator(f1, 90, rate), resonator(f2, 110, rate), resonator(f3, 170, rate)];
    // Gentle melody: wander a little, fall at the end of statements, rise for questions.
    const contour = 1 + 0.08 * Math.sin(index * 0.9) + (random() - 0.5) * 0.12;
    const f0 = base * contour * (u.question ? 1.12 : 1);
    const amp = u.type === "consonant" ? 0.55 : 1;
    for (let k = 0; k < n && pos + k < out.length; k++) {
      const env = Math.min(1, k / (0.008 * rate)) * Math.min(1, (n - k) / (0.018 * rate));
      phase += f0 / rate;
      if (phase >= 1) phase -= 1;
      // Glottal-like pulse (sawtooth softened) plus a little breath noise.
      let src = (1 - 2 * phase) * 0.8 + (random() - 0.5) * (u.type === "consonant" ? 0.9 : 0.08);
      let y = 0;
      for (const f of filters) src = f(src);
      y = src;
      out[pos + k] += y * env * amp;
    }
    pos += n;
  });
  // Normalise to a comfortable level.
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  if (peak > 0) for (let i = 0; i < out.length; i++) out[i] = (out[i] / peak) * 0.8;
  return out.subarray(0, Math.min(out.length, pos + Math.floor(0.15 * rate)));
}

// Encode mono float samples as a 16-bit PCM WAV file.
export function wav(samples, rate = SAMPLE_RATE) {
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++)
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), i * 2);
  const head = Buffer.alloc(44);
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write("WAVE", 8);
  head.write("fmt ", 12);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20); // PCM
  head.writeUInt16LE(1, 22); // mono
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write("data", 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

export function babbleWav(text, options = {}) {
  return wav(synthesize(text, options), options.rate || SAMPLE_RATE);
}
