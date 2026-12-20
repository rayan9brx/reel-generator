// Synthesises the reel sound effects in code (no API, no downloads) into public/audio/sfx/.
// Run with `npm run make-sfx`. Files that already exist are left alone, so a hand-picked
// replacement with the same name is never overwritten. Each sound is at most 2 s, mono,
// 16-bit 44.1 kHz WAV, normalised to the same peak.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RATE = 44100;
const MAX_SEC = 2;
/** Peak after normalising (about -1 dBFS). */
const PEAK = 0.89;
const OUT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "audio", "sfx");

// Seeded noise, so every run makes the same files.
let seed = 0x9e3779b9;
function rand(): number {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const noise = () => rand() * 2 - 1;

function buffer(sec: number): Float32Array {
  return new Float32Array(Math.round(Math.min(sec, MAX_SEC) * RATE));
}

/** State-variable filter; returns band-pass and low-pass outputs for one sample. */
function svf() {
  let low = 0;
  let band = 0;
  return (x: number, cutoff: number, q = 0.7) => {
    const f = 2 * Math.sin((Math.PI * Math.min(cutoff, RATE / 6)) / RATE);
    low += f * band;
    const high = x - low - band / q;
    band += f * high;
    return { low, band, high };
  };
}

/** Adds a decaying sine (with an optional pitch glide) at `at` seconds. */
function tone(out: Float32Array, at: number, sec: number, freq: number, gain: number, decay: number, freqEnd = freq) {
  const start = Math.round(at * RATE);
  const n = Math.round(sec * RATE);
  let phase = 0;
  for (let i = 0; i < n && start + i < out.length; i++) {
    const t = i / RATE;
    const f = freq * Math.pow(freqEnd / freq, i / n);
    phase += (2 * Math.PI * f) / RATE;
    const attack = Math.min(1, t / 0.004);
    out[start + i]! += Math.sin(phase) * gain * attack * Math.exp(-t * decay);
  }
}

// ---------------------------------------------------------------------------
// The sounds

/** Noise through a band-pass sweeping up then down, swelling into the middle. */
function whoosh(): Float32Array {
  const out = buffer(0.7);
  const filter = svf();
  for (let i = 0; i < out.length; i++) {
    const p = i / out.length;
    const cutoff = 250 + 3800 * Math.sin(Math.PI * Math.pow(p, 0.8));
    const env = Math.pow(Math.sin(Math.PI * Math.pow(p, 0.7)), 2);
    out[i] = filter(noise(), cutoff, 1.2).band * env;
  }
  return out;
}

/** A short bubble: sine dropping quickly in pitch. */
function pop(): Float32Array {
  const out = buffer(0.15);
  tone(out, 0, 0.15, 950, 1, 38, 280);
  tone(out, 0, 0.05, 1900, 0.25, 90, 600);
  return out;
}

/** A tight UI click: tiny noise burst plus a high tick. */
function click(): Float32Array {
  const out = buffer(0.04);
  const filter = svf();
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    out[i] = filter(noise(), 3500, 1.5).band * Math.exp(-t * 260);
  }
  tone(out, 0, 0.04, 2600, 0.5, 220);
  return out;
}

/** A bell: fundamental plus inharmonic partials, long decay. */
function ding(): Float32Array {
  const out = buffer(1.3);
  const f = 1318.5; // E6
  tone(out, 0, 1.3, f, 1, 4.5);
  tone(out, 0, 1.0, f * 2.76, 0.35, 8);
  tone(out, 0, 0.6, f * 5.4, 0.12, 14);
  return out;
}

/** A short major chime: C5, E5, G5, C6 rolled upward. */
function success(): Float32Array {
  const out = buffer(1.4);
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((f, k) => {
    const at = k * 0.07;
    tone(out, at, 1.4 - at, f, 0.8, 4);
    tone(out, at, 0.8 - at, f * 2, 0.18, 9);
  });
  return out;
}

/** A low, soft double buzz: low-passed square-ish wave at A2, two short pulses. */
function error(): Float32Array {
  const out = buffer(0.5);
  const filter = svf();
  const f = 110;
  const pulses = [
    [0, 0.17],
    [0.23, 0.42],
  ] as const;
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    phase += f / RATE;
    // A few odd harmonics: buzzy but not harsh.
    const w = Math.sin(2 * Math.PI * phase) + Math.sin(6 * Math.PI * phase) / 3 + Math.sin(10 * Math.PI * phase) / 5;
    let env = 0;
    for (const [a, b] of pulses) {
      if (t >= a && t < b) env = Math.min(1, (t - a) / 0.015, (b - t) / 0.04);
    }
    out[i] = filter(w * env, 700, 0.6).low;
  }
  return out;
}

/** Two seconds of keyboard: short random clicks at an uneven typing rhythm. */
function typing(): Float32Array {
  const out = buffer(2);
  let at = 0.02;
  while (at < 1.95) {
    const start = Math.round(at * RATE);
    const filter = svf();
    const cutoff = 1800 + rand() * 2600;
    const gain = 0.45 + rand() * 0.55;
    const n = Math.round(0.03 * RATE);
    for (let i = 0; i < n && start + i < out.length; i++) {
      const t = i / RATE;
      out[start + i]! += filter(noise(), cutoff, 2).band * gain * Math.exp(-t * 180);
    }
    tone(out, at, 0.025, 180 + rand() * 80, 0.25 * gain, 160); // the key bottoming out
    // Mostly quick keystrokes, now and then a short pause.
    at += rand() < 0.12 ? 0.2 + rand() * 0.15 : 0.06 + rand() * 0.08;
  }
  return out;
}

const SOUNDS: Record<string, () => Float32Array> = { whoosh, pop, click, ding, success, error, typing };

// ---------------------------------------------------------------------------
// Output

/** Scales to PEAK and fades the last 5 ms so the file never ends on a click. */
function normalize(samples: Float32Array): Float32Array {
  const fade = Math.round(0.005 * RATE);
  for (let i = 0; i < fade && i < samples.length; i++) samples[samples.length - 1 - i]! *= i / fade;
  let max = 0;
  for (const s of samples) max = Math.max(max, Math.abs(s));
  if (max > 0) for (let i = 0; i < samples.length; i++) samples[i]! *= PEAK / max;
  return samples;
}

function wav(samples: Float32Array): Buffer {
  const data = samples.length * 2;
  const b = Buffer.alloc(44 + data);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + data, 4);
  b.write("WAVE", 8);
  b.write("fmt ", 12);
  b.writeUInt32LE(16, 16); // fmt chunk size
  b.writeUInt16LE(1, 20); // PCM
  b.writeUInt16LE(1, 22); // mono
  b.writeUInt32LE(RATE, 24);
  b.writeUInt32LE(RATE * 2, 28); // byte rate
  b.writeUInt16LE(2, 32); // block align
  b.writeUInt16LE(16, 34); // bits per sample
  b.write("data", 36);
  b.writeUInt32LE(data, 40);
  samples.forEach((s, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, s)) * 32767), 44 + i * 2));
  return b;
}

mkdirSync(OUT_DIR, { recursive: true });
for (const [name, make] of Object.entries(SOUNDS)) {
  const file = path.join(OUT_DIR, `${name}.wav`);
  // Generate anyway so the seeded noise stays the same for the files that are made.
  const samples = normalize(make());
  if (existsSync(file)) {
    console.log(`skip   ${name}.wav (exists)`);
    continue;
  }
  writeFileSync(file, wav(samples));
  console.log(`wrote  ${name}.wav  ${(samples.length / RATE).toFixed(2)} s`);
}
