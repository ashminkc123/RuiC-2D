// Phoneme-aware lip-sync ("visemes").
//
// The original app opened the mouth by loudness only and wiggled the mouth shape with
// a sine wave. Here we estimate WHICH vowel is being said from its formants (the
// resonant frequencies of the mouth and throat):
//   - F1 (roughly 250–1000 Hz) is high for open vowels like "a" and low for "i"/"u".
//   - F2 is high (above ~1700 Hz) for front vowels "i"/"e" and low (below ~1100 Hz)
//     for rounded vowels "o"/"u".
// The avatar runtime takes mouthForm from -1 (wide "i") to +1 (round "o"), and its
// mouth sprites switch between A / half-A / I / O, so we output:
//   open: 0..1 how far the jaw opens (loudness x vowel openness)
//   form: -1..1 wide to round
// This is a lightweight heuristic, not speech recognition, so it works in any language
// and runs in real time in the browser.

// Estimate the first two formants with linear prediction (LPC), the standard
// technique in speech analysis. LPC fits a smooth "vocal tract" filter to a short
// frame of audio; the peaks of that filter's response are the formants. Unlike a raw
// FFT, the LPC envelope isn't confused by the individual harmonics of the voice.
export function lpcFormants(samples, start, length, sampleRate, order = 12) {
  // Downsample to ~12 kHz (formants of interest are below 3.5 kHz).
  const step = Math.max(1, Math.round(sampleRate / 12000));
  const fs = sampleRate / step;
  const n = Math.floor(length / step);
  if (n < order * 2) return null;
  const x = new Float64Array(n);
  let prev = 0;
  for (let i = 0; i < n; i++) {
    let v = 0;
    for (let k = 0; k < step; k++) v += samples[(start | 0) + i * step + k] || 0;
    v /= step;
    const w = 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (n - 1)); // Hamming window
    x[i] = (v - 0.95 * prev) * w; // pre-emphasis
    prev = v;
  }
  // Autocorrelation and Levinson–Durbin recursion.
  const r = new Float64Array(order + 1);
  for (let lag = 0; lag <= order; lag++) {
    let sum = 0;
    for (let i = lag; i < n; i++) sum += x[i] * x[i - lag];
    r[lag] = sum;
  }
  if (r[0] <= 1e-12) return null;
  r[0] *= 1.0001; // tiny white-noise correction for stability
  let a = new Float64Array(order + 1);
  a[0] = 1;
  let err = r[0];
  for (let i = 1; i <= order; i++) {
    let acc = r[i];
    for (let j = 1; j < i; j++) acc += a[j] * r[i - j];
    const k = -acc / err;
    const next = a.slice();
    for (let j = 1; j < i; j++) next[j] = a[j] + k * a[i - j];
    next[i] = k;
    a = next;
    err *= 1 - k * k;
    if (err <= 0) return null;
  }
  // Evaluate the envelope 1/|A(f)| and pick peaks in ascending frequency.
  const peaks = [];
  let p2 = 0,
    p1 = 0;
  for (let f = 150; f <= 3400; f += 10) {
    let re = 0,
      im = 0;
    for (let k = 0; k <= order; k++) {
      const ang = (-2 * Math.PI * f * k) / fs;
      re += a[k] * Math.cos(ang);
      im += a[k] * Math.sin(ang);
    }
    const env = 1 / Math.hypot(re, im);
    if (f > 160 && p1 > p2 && p1 >= env) peaks.push(f - 10);
    p2 = p1;
    p1 = env;
  }
  const f1 = peaks.find((f) => f >= 200 && f < 1100);
  if (!f1) return null;
  const f2 = peaks.find((f) => f > f1 + 150);
  return { f1, f2: f2 ?? f1 + 600 };
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Classify a vowel from its first two formants (Hz).
// Returns { openness: 0..1, form: -1..1, vowel, f1, f2 }.
// "form" uses the same scale as the avatar runtime's vowel regions:
//   i < -0.55 <= e < -0.2 <= a < 0.35 <= o < 0.75 <= u
export function classifyFormants(f1, f2) {
  const openness = clamp((f1 - 300) / 380, 0, 1); // jaw: low F1 = closed (i, u)
  const close = 1 - openness;
  const front = clamp((f2 - 1350) / 350, 0, 1); // tongue forward: high F2 (i, e)
  const round = (1 - front) * clamp((1060 - f2) / 140, 0, 1); // lips rounded: low F2 (o, u)
  const form = clamp(-front * (0.3 + 0.5 * close) + round * (0.45 + 0.5 * close), -1, 1);
  let vowel;
  if (form < -0.55) vowel = "i";
  else if (form < -0.2) vowel = "e";
  else if (form < 0.35) vowel = "a";
  else if (form < 0.75) vowel = "o";
  else vowel = "u";
  return { openness, form, vowel, f1, f2 };
}

// Analyse a whole decoded clip into one frame per 1/fps second.
// Returns an array of { level, openness, form, vowel }.
export function analyzeClip(samples, sampleRate, { fps = 60, size = Math.round(sampleRate * 0.032) } = {}) {
  const frames = [];
  const hop = sampleRate / fps;
  for (let t = 0; t * hop < samples.length; t++) {
    const center = Math.floor(t * hop),
      start = Math.max(0, Math.floor(center - size / 2));
    let sum = 0,
      count = 0;
    for (let i = center; i < Math.min(samples.length, center + hop); i++) {
      sum += samples[i] * samples[i];
      count++;
    }
    const level = Math.sqrt(sum / Math.max(1, count));
    if (level < 0.004) {
      frames.push({ level, openness: 0, form: 0, vowel: null });
      continue;
    }
    const fm = lpcFormants(samples, start, size, sampleRate);
    if (!fm) {
      frames.push({ level, openness: 0.5, form: 0, vowel: null });
      continue;
    }
    const c = classifyFormants(fm.f1, fm.f2);
    frames.push({ level, openness: c.openness, form: c.form, vowel: c.vowel });
  }
  // Light smoothing so the mouth doesn't flicker between shapes every frame.
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1],
      b = frames[i];
    if (b.vowel && a.vowel) {
      b.form = a.form * 0.45 + b.form * 0.55;
      b.openness = a.openness * 0.4 + b.openness * 0.6;
    }
  }
  return frames;
}

// Mouth parameters for the avatar from loudness (0..1) and a classified frame.
export function mouthFrom(level, frame) {
  if (!frame || !frame.vowel || level <= 0) return { mouthOpen: level, mouthForm: 0 };
  const shape = 0.55 + 0.6 * frame.openness; // "i"/"u" open less than "a"
  return { mouthOpen: clamp(level * shape, 0, 1), mouthForm: frame.form };
}

// Real-time version for a microphone: pass the AnalyserNode's time-domain buffer.
export function classifyLive(samples, sampleRate) {
  const fm = lpcFormants(samples, 0, samples.length, sampleRate);
  return fm ? classifyFormants(fm.f1, fm.f2) : null;
}
