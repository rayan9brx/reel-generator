import { useMemo } from "react";
import { AbsoluteFill, Html5Audio, Sequence, getStaticFiles, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { alpha, colors } from "./brand";
import { Grain, LogoDot, SceneShell, SceneView, TRANSITION_FRAMES, sceneTimeline, themeSequence, themes } from "./scenes";
import { safeStyle, type ReelStyle } from "./scenes/style";
import { normalizeScenes, type Scene } from "./scenes/types";
import type { ReelScript } from "./types";

export type VoiceWord = {
  word: string;
  start: number; // seconds
  end: number; // seconds
  /** 0 = hook, i + 1 = lines[i]; with scenes, the scene index. */
  segment: number;
};

export type VoiceTrack = {
  audioSrc: string;
  durationSec: number;
  /** One entry per spoken part: hook first, then each line (= one per scene). */
  segments: { start: number; end: number }[];
  words: VoiceWord[];
};

export type ReelProps = ReelScript & {
  voice?: VoiceTrack | null;
  scenes?: Scene[] | null;
  /** Style rules from data/style.json (clamped to safe limits). Missing = the default look. */
  style?: ReelStyle | null;
};

export const Reel: React.FC<ReelProps> = ({ hook, lines, scenes, voice, style }) => {
  const { fps, durationInFrames } = useVideoConfig();

  const list = resolveScenes(hook, lines, scenes);
  // Long scenes come back split into several beats, so themes follow the timeline, not the script.
  const look = useMemo(() => safeStyle(style), [style]);
  const timeline = sceneTimeline(list, voice, fps, durationInFrames, look.pacing.sceneSec);
  const themeNames = themeSequence(timeline.map((t) => t.scene.visual));
  const audio = useAudioFiles();

  return (
    <AbsoluteFill style={{ backgroundColor: colors.background }}>
      {/* Later scenes are drawn on top, so each one wipes or slides in over the previous one. */}
      {timeline.map((t, i) => {
        const last = i === timeline.length - 1;
        const theme = themes[themeNames[i]!];
        return (
          <Sequence key={i} from={t.from} durationInFrames={Math.max(1, t.dur + (last ? 0 : TRANSITION_FRAMES))} layout="none">
            <SceneShell index={i} theme={theme} dur={t.dur} last={last} style={look}>
              <SceneView scene={t.scene} theme={theme} dur={t.dur} instant={i === 0} style={look} />
            </SceneShell>
          </Sequence>
        );
      })}

      <Grain />

      <LogoDot starts={timeline.map((t) => t.from)} />

      {voice && <Html5Audio src={voice.audioSrc} />}

      {audio.music && (
        <Html5Audio
          src={staticFile(MUSIC)}
          loop
          // Low under the voice, fading out over the last second.
          volume={(f) => MUSIC_VOLUME * interpolate(f, [durationInFrames - fps, durationInFrames], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })}
        />
      )}

      {/* A whoosh on every scene change, starting a little before the cut so it peaks on it. */}
      {audio.whoosh &&
        timeline.slice(1).map((t, i) => (
          <Sequence key={`whoosh-${i}`} from={Math.max(0, t.from - WHOOSH_LEAD)} durationInFrames={Math.round(fps * 1.5)} layout="none">
            <Html5Audio src={staticFile(WHOOSH)} volume={WHOOSH_VOLUME} />
          </Sequence>
        ))}

      <ProgressBar />
    </AbsoluteFill>
  );
};

const MUSIC = "audio/music.mp3";
const WHOOSH = "audio/whoosh.mp3";
const MUSIC_VOLUME = 0.15;
const WHOOSH_VOLUME = 0.5;
/** Frames the whoosh starts before the cut. */
const WHOOSH_LEAD = 3;

/**
 * Which optional sound files exist in public/. Missing files are skipped silently. Where Remotion
 * cannot list public/ (the in-browser Player) this finds nothing, so those previews stay without them.
 */
function useAudioFiles(): { music: boolean; whoosh: boolean } {
  return useMemo(() => {
    let names: Set<string>;
    try {
      names = new Set(getStaticFiles().map((f) => f.name.replace(/\\/g, "/")));
    } catch {
      names = new Set();
    }
    return { music: names.has(MUSIC), whoosh: names.has(WHOOSH) };
  }, []);
}

/**
 * The script's scenes, if they still belong to its spoken parts (hook + lines). Otherwise, e.g. for
 * scripts from before scenes existed, one big-text scene per spoken part plus an end card.
 */
function resolveScenes(hook: string, lines: string[], scenes: Scene[] | null | undefined): Scene[] {
  const parts = [hook, ...lines];
  const matches =
    scenes &&
    scenes.length === parts.length &&
    scenes.every((s, i) => s.spoken.trim() === (parts[i] ?? "").trim());
  if (matches) return normalizeScenes(scenes);

  const derived: Scene[] = parts.map((spoken) => ({ text: spoken, spoken, visual: "bigText" }));
  // The end card picks its line's language from the text around it.
  return normalizeScenes([...derived, { text: parts.join(" "), spoken: "", visual: "endCard" }]);
}

const ProgressBar: React.FC = () => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const progress = Math.min(1, (frame + 1) / durationInFrames);

  return (
    <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 8, background: alpha(colors.primary, 0.18) }}>
      <div
        style={{
          width: `${progress * 100}%`,
          height: "100%",
          background: colors.primary,
        }}
      />
    </div>
  );
};
