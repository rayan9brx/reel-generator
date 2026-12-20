import { useMemo } from "react";
import { AbsoluteFill, Html5Audio, Sequence, getStaticFiles, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { alpha, colors } from "./brand";
import { Grain, LogoDot, SceneShell, SceneView, TRANSITION_FRAMES, sceneTimeline, themeSequence, themes } from "./scenes";
import { safeStyle, type ReelStyle } from "./scenes/style";
import { normalizeScenes, sanitizeScene, type Scene } from "./scenes/types";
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

/** A scene as the script stores it: with an optional sound effect from public/audio/sfx/. */
export type SfxScene = Scene & { sfx?: string | null };

export type ReelProps = ReelScript & {
  voice?: VoiceTrack | null;
  scenes?: SfxScene[] | null;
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
  const sfxFiles = useSfxFiles();
  const sfx = sceneSfx(list, scenes);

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

      {/* Each scene's sound effect as it starts (no background music). */}
      {timeline.map((t, i) => {
        const name = sfx.get(t.scene);
        const file = name && sfxFiles(name);
        if (!file) return null;
        return (
          <Sequence key={`sfx-${i}`} from={t.from} durationInFrames={Math.max(1, Math.min(Math.round(fps * SFX_MAX_SEC), durationInFrames - t.from))} layout="none">
            <Html5Audio src={staticFile(file)} volume={SFX_VOLUME} />
          </Sequence>
        );
      })}

      <ProgressBar />
    </AbsoluteFill>
  );
};

const SFX_DIR = "audio/sfx";
/** Quiet enough that the voice stays clear. */
const SFX_VOLUME = 0.4;
/** Sound effects are at most 2 s long (scripts/make-sfx.ts). */
const SFX_MAX_SEC = 2;
const SFX_EXTENSIONS = ["wav", "mp3", "ogg", "m4a"];

/**
 * Maps a sound effect name to its file in public/ (the name is the file name without extension).
 * Where Remotion can list public/ (studio, render) a name without a file is skipped. Where it cannot
 * (the in-browser Player) the .wav that make-sfx writes is assumed.
 */
function useSfxFiles(): (name: string) => string | null {
  return useMemo(() => {
    let listed: Set<string>;
    try {
      listed = new Set(getStaticFiles().map((f) => f.name.replace(/\\/g, "/")));
    } catch {
      listed = new Set();
    }
    return (name: string) => {
      if (!/^[a-z0-9_-]+$/i.test(name)) return null;
      if (listed.size === 0) return `${SFX_DIR}/${name}.wav`;
      const ext = SFX_EXTENSIONS.find((e) => listed.has(`${SFX_DIR}/${name}.${e}`));
      return ext ? `${SFX_DIR}/${name}.${ext}` : null;
    };
  }, []);
}

/**
 * The sound effect of each resolved scene. normalizeScenes drops the sfx field, so it is matched back
 * from the script's scenes by spoken text, in order. Keyed by scene object: the timeline keeps that
 * object on a scene's first beat only, so a split scene plays its sound once.
 */
function sceneSfx(list: Scene[], scenes: SfxScene[] | null | undefined): Map<Scene, string> {
  const out = new Map<Scene, string>();
  if (!scenes?.some((s) => s.sfx)) return out;
  const keys = scenes.map((s) => sanitizeScene(s).spoken);
  const used = new Set<number>();
  for (const scene of list) {
    const i = keys.findIndex((k, j) => !used.has(j) && k === scene.spoken);
    if (i < 0) continue;
    used.add(i);
    const name = scenes[i]!.sfx;
    if (name && scene.visual !== "endCard") out.set(scene, name);
  }
  return out;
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
