import { AbsoluteFill, Html5Audio, Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import { alpha, colors } from "./brand";
import { LogoDot, SceneShell, SceneView, TRANSITION_FRAMES, sceneTimeline, themeSequence, themes } from "./scenes";
import { END_CARD_TEXT_DE, normalizeScenes, type Scene } from "./scenes/types";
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

export type ReelProps = ReelScript & { voice?: VoiceTrack | null; scenes?: Scene[] | null };

export const Reel: React.FC<ReelProps> = ({ hook, lines, scenes, voice }) => {
  const { fps, durationInFrames } = useVideoConfig();

  const list = resolveScenes(hook, lines, scenes);
  const timeline = sceneTimeline(list, voice, fps, durationInFrames);
  const themeNames = themeSequence(list.map((s) => s.visual));

  return (
    <AbsoluteFill style={{ backgroundColor: colors.primary }}>
      {/* Later scenes are drawn on top, so each one wipes or slides in over the previous one. */}
      {timeline.map((t, i) => {
        const last = i === timeline.length - 1;
        const theme = themes[themeNames[i]!];
        return (
          <Sequence key={i} from={t.from} durationInFrames={Math.max(1, t.dur + (last ? 0 : TRANSITION_FRAMES))} layout="none">
            <SceneShell index={i} theme={theme} dur={t.dur} last={last}>
              <SceneView scene={t.scene} theme={theme} dur={t.dur} />
            </SceneShell>
          </Sequence>
        );
      })}

      <LogoDot starts={timeline.map((t) => t.from)} />

      {voice && <Html5Audio src={voice.audioSrc} />}

      <ProgressBar />
    </AbsoluteFill>
  );
};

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
  return normalizeScenes([...derived, { text: END_CARD_TEXT_DE, spoken: "", visual: "endCard" }]);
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
          // Thin light edge so the near-black bar still shows on dark scenes.
          boxShadow: `0 2px 0 ${alpha(colors.surface, 0.7)}`,
        }}
      />
    </div>
  );
};
