// When each scene is on screen. With a voice-over a scene starts on the first word of its
// "spoken" text and ends where the next scene's first word starts. Scenes longer than
// MAX_SCENE_SEC are split into shorter beats so the picture never sits still for long.
import { MAX_WORDS, splitWords, type Scene } from "./types";

type VoiceTiming = {
  segments: { start: number; end: number }[];
  words: { word: string; start: number; end: number; segment: number }[];
};

export type TimedScene = { scene: Scene; from: number; dur: number };

/** Shortest a scene may get, in frames. */
const MIN_FRAMES = 12;
/** Longest a scene may stay on screen before it is split. */
export const MAX_SCENE_SEC = 2.5;

export function sceneTimeline(
  scenes: Scene[],
  voice: VoiceTiming | null | undefined,
  fps: number,
  total: number,
  /** Longest a scene may stay on screen (from the style); longer ones are split. */
  maxSec: number = MAX_SCENE_SEC,
): TimedScene[] {
  const n = scenes.length;
  if (n === 0) return [];

  let starts: number[];
  if (voice) {
    const lastWordEnd = voice.words.reduce((m, w) => Math.max(m, w.end), 0);
    starts = scenes.map((_, i) => {
      if (i === 0) return 0;
      const first = voice.words.find((w) => w.segment === i);
      const sec = first?.start ?? voice.segments[i]?.start;
      // Not spoken (an end card added after the voice-over): right after the last word.
      return Math.round((sec ?? lastWordEnd + 0.2) * fps);
    });
  } else {
    // Silent: share the length by how much each scene says.
    const weights = scenes.map((s) => Math.max(3, s.spoken.split(/\s+/).length));
    const sum = weights.reduce((a, b) => a + b, 0);
    let acc = 0;
    starts = weights.map((w) => {
      const from = Math.round((acc / sum) * total);
      acc += w;
      return from;
    });
  }

  // Keep starts in order, each scene at least MIN_FRAMES long, all inside the video.
  for (let i = 0; i < n; i++) {
    const earliest = i === 0 ? 0 : starts[i - 1]! + MIN_FRAMES;
    const latest = Math.max(0, total - MIN_FRAMES * (n - i));
    starts[i] = Math.min(Math.max(starts[i]!, earliest), latest);
  }

  const timed = scenes.map((scene, i) => ({
    scene,
    from: starts[i]!,
    dur: (i + 1 < n ? starts[i + 1]! : total) - starts[i]!,
  }));

  return timed.flatMap((t, i) => splitLong(t, i, voice, fps, maxSec));
}

/**
 * Cuts a scene longer than maxSec into equal beats. The first beat keeps the scene's own
 * visual; every later beat is big text with the words spoken during it (from the voice timing,
 * or an even share of "spoken" when silent), so the screen changes with the voice.
 * The end card stays whole: it is the reel's last, static-by-design frame.
 */
function splitLong(t: TimedScene, index: number, voice: VoiceTiming | null | undefined, fps: number, maxSec: number): TimedScene[] {
  const max = Math.max(MIN_FRAMES, Math.round(maxSec * fps));
  if (t.dur <= max || t.scene.visual === "endCard") return [t];

  const k = Math.ceil(t.dur / max);
  const bounds = Array.from({ length: k + 1 }, (_, j) => t.from + Math.round((j * t.dur) / k));
  const spoken = splitWords(t.scene.spoken);

  return bounds.slice(0, k).map((from, j) => {
    const to = bounds[j + 1]!;
    const part: TimedScene = { scene: t.scene, from, dur: to - from };
    if (j === 0) return part;

    let words: string[];
    if (voice) {
      words = voice.words
        .filter((w) => w.segment === index && w.start * fps >= from - 2 && w.start * fps < to - 2)
        .map((w) => w.word);
    } else {
      words = spoken.slice(Math.round((j * spoken.length) / k), Math.round(((j + 1) * spoken.length) / k));
    }
    const text = beatText(words) || t.scene.text;
    const accent = splitWords(text).find((w) => clean(w) === clean(t.scene.accentWord ?? "")) ?? longest(text);
    part.scene = { text, spoken: words.join(" ") || t.scene.spoken, visual: "bigText", accentWord: accent };
    return part;
  });
}

const clean = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Up to MAX_WORDS of the given words, short filler words dropped first, edge punctuation removed. */
function beatText(words: string[]): string {
  let w = words.map((x) => x.replace(/^[^\p{L}\p{N}]+|[,;:.…]+$/gu, "")).filter(Boolean);
  while (w.length > MAX_WORDS) {
    const filler = w.findIndex((x, i) => i > 0 && clean(x).length <= 3);
    if (filler < 0) break;
    w.splice(filler, 1);
  }
  w = w.slice(0, MAX_WORDS);
  return w.join(" ");
}

function longest(text: string): string | null {
  const w = splitWords(text);
  if (w.length < 2) return null;
  return w.reduce((a, b) => (clean(b).length > clean(a).length ? b : a));
}
