// When each scene is on screen. With a voice-over a scene starts on the first word of its
// "spoken" text and ends where the next scene's first word starts.
import type { Scene } from "./types";

type VoiceTiming = {
  segments: { start: number; end: number }[];
  words: { start: number; end: number; segment: number }[];
};

export type TimedScene = { scene: Scene; from: number; dur: number };

/** Shortest a scene may get, in frames. */
const MIN_FRAMES = 12;

export function sceneTimeline(scenes: Scene[], voice: VoiceTiming | null | undefined, fps: number, total: number): TimedScene[] {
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

  return scenes.map((scene, i) => ({
    scene,
    from: starts[i]!,
    dur: (i + 1 < n ? starts[i + 1]! : total) - starts[i]!,
  }));
}
