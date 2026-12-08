import {
  AbsoluteFill,
  Html5Audio,
  OffthreadVideo,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import type { ReelScript } from "./types";

const HOOK_SEC = 2;
const OUTRO_SEC = 2;
const END_CARD_SEC = 1.5;
const FADE_FRAMES = 6;
const OUTRO_TEXT = "Link in Bio · rezumo.eu";

export type VoiceWord = {
  word: string;
  start: number; // seconds
  end: number; // seconds
  /** 0 = hook, i + 1 = lines[i] */
  segment: number;
};

export type VoiceTrack = {
  audioSrc: string;
  durationSec: number;
  /** One entry per spoken part: hook first, then each line. */
  segments: { start: number; end: number }[];
  words: VoiceWord[];
};

export type ReelProps = ReelScript & { voice?: VoiceTrack | null };

type Slot = { text: string; from: number; dur: number; size: number };

export const Reel: React.FC<ReelProps> = ({ hook, lines, screenClip, voice }) => {
  const { fps, durationInFrames } = useVideoConfig();

  const slots = voice ? voiceSlots(hook, lines, voice, fps, durationInFrames) : evenSlots(hook, lines, fps, durationInFrames);

  // Without a clip the text carries the video, so it gets more motion.
  const motion = !screenClip;

  return (
    <AbsoluteFill style={{ backgroundColor: "black" }}>
      {screenClip ? (
        <OffthreadVideo
          src={/^https?:\/\//.test(screenClip) ? screenClip : staticFile(screenClip)}
          muted
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      ) : (
        <GradientBackground />
      )}

      {slots.map((s, i) =>
        s.dur > 0 ? (
          <Sequence key={i} from={s.from} durationInFrames={s.dur} layout="none">
            <TopThirdText text={s.text} size={s.size} motion={motion} />
          </Sequence>
        ) : null,
      )}

      {voice && (
        <>
          <Html5Audio src={voice.audioSrc} />
          <Captions words={voice.words} />
        </>
      )}
    </AbsoluteFill>
  );
};

/** Silent version: hook for 2 s, lines split evenly, outro for the last 2 s. */
function evenSlots(hook: string, lines: string[], fps: number, total: number): Slot[] {
  const hookFrames = HOOK_SEC * fps;
  const outroStart = total - OUTRO_SEC * fps;
  const perLine = lines.length > 0 ? Math.floor(Math.max(0, outroStart - hookFrames) / lines.length) : 0;

  const slots: Slot[] = [{ text: hook, from: 0, dur: hookFrames, size: 96 }];
  if (perLine > 0) {
    lines.forEach((line, i) => {
      const from = hookFrames + i * perLine;
      // Last line absorbs rounding leftovers so there is no gap before the outro.
      const dur = i === lines.length - 1 ? outroStart - from : perLine;
      slots.push({ text: line, from, dur, size: 72 });
    });
  }
  slots.push({ text: OUTRO_TEXT, from: outroStart, dur: total - outroStart, size: 80 });
  return slots;
}

/** Voice version: each part stays up from the moment it's spoken until the next part starts. */
function voiceSlots(hook: string, lines: string[], voice: VoiceTrack, fps: number, total: number): Slot[] {
  const outroStart = Math.max(1, total - Math.round(END_CARD_SEC * fps));
  const texts = [hook, ...lines];
  const starts = texts.map((_, i) => (i === 0 ? 0 : Math.round((voice.segments[i]?.start ?? 0) * fps)));

  const slots: Slot[] = texts.map((text, i) => {
    const from = Math.min(starts[i]!, outroStart);
    const to = Math.min(i + 1 < texts.length ? starts[i + 1]! : outroStart, outroStart);
    return { text, from, dur: Math.max(0, to - from), size: i === 0 ? 96 : 72 };
  });
  slots.push({ text: OUTRO_TEXT, from: outroStart, dur: total - outroStart, size: 80 });
  return slots;
}

// ---------------------------------------------------------------------------
// Captions

type Chunk = { words: VoiceWord[]; from: number; to: number }; // seconds

/** Groups words into 3–4 word chunks without crossing from one part (hook/line) into the next. */
function buildChunks(words: VoiceWord[]): Chunk[] {
  const bySegment = new Map<number, VoiceWord[]>();
  for (const w of words) {
    const list = bySegment.get(w.segment) ?? [];
    list.push(w);
    bySegment.set(w.segment, list);
  }

  const groups: VoiceWord[][] = [];
  for (const segWords of [...bySegment.entries()].sort((a, b) => a[0] - b[0]).map((e) => e[1])) {
    // Split n words into ceil(n / 4) groups of near-equal size (mostly 3–4 words).
    const count = Math.ceil(segWords.length / 4);
    let i = 0;
    for (let g = 0; g < count; g++) {
      const size = Math.round((segWords.length - i) / (count - g));
      groups.push(segWords.slice(i, i + size));
      i += size;
    }
  }

  return groups.map((group, i) => {
    const next = groups[i + 1];
    const lastEnd = group[group.length - 1]!.end;
    // Stay up until the next chunk starts, but don't linger through long pauses.
    const to = next ? Math.min(next[0]!.start, lastEnd + 0.6) : lastEnd + 0.6;
    return { words: group, from: group[0]!.start, to: Math.max(to, lastEnd) };
  });
}

const Captions: React.FC<{ words: VoiceWord[] }> = ({ words }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;

  const chunk = buildChunks(words).find((c) => t >= c.from && t < c.to);
  if (!chunk) return null;

  // The current word is the last one that has started; it stays lit through short gaps.
  let active = 0;
  chunk.words.forEach((w, i) => {
    if (t >= w.start) active = i;
  });

  const chunkFrame = frame - Math.round(chunk.from * fps);
  const pop = spring({ frame: chunkFrame, fps, config: { damping: 14, stiffness: 200 }, durationInFrames: 8 });

  return (
    <AbsoluteFill
      style={{
        top: "33.33%",
        height: "33.33%",
        justifyContent: "center",
        alignItems: "center",
        padding: "0 60px",
      }}
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "center",
          // Wide enough for the 14px outline plus the active word's scale-up.
          columnGap: "0.4em",
          rowGap: "0.05em",
          transform: `scale(${0.85 + pop * 0.15})`,
          fontFamily: "Inter, 'Helvetica Neue', Arial, sans-serif",
          fontWeight: 900,
          fontSize: 92,
          lineHeight: 1.1,
          textAlign: "center",
        }}
      >
        {chunk.words.map((w, i) => {
          const isActive = i === active && t >= w.start;
          return (
            <span
              key={i}
              style={{
                color: isActive ? "#FFE14D" : "white",
                WebkitTextStroke: "14px black",
                paintOrder: "stroke fill",
                textShadow: "0 6px 18px rgba(0,0,0,0.55)",
                transform: isActive ? "scale(1.08)" : "none",
                display: "inline-block",
              }}
            >
              {w.word}
            </span>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// Background and top-third text

const GradientBackground: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const angle = (t * 12) % 360;
  const hue = 225 + Math.sin(t * 0.4) * 25;

  const blob = (x: number, y: number, size: number, color: string, speed: number) => (
    <div
      style={{
        position: "absolute",
        left: x + Math.sin(t * speed) * 120,
        top: y + Math.cos(t * speed * 0.8) * 160,
        width: size,
        height: size,
        borderRadius: "50%",
        background: color,
        filter: "blur(120px)",
        opacity: 0.55,
      }}
    />
  );

  return (
    <AbsoluteFill
      style={{
        background: `linear-gradient(${angle}deg, hsl(${hue}, 70%, 18%), hsl(${hue + 50}, 75%, 32%), hsl(${hue + 110}, 70%, 22%))`,
        overflow: "hidden",
      }}
    >
      {blob(-100, 300, 700, `hsl(${hue + 160}, 90%, 55%)`, 0.5)}
      {blob(500, 1100, 800, `hsl(${hue + 20}, 90%, 60%)`, 0.35)}
      {blob(200, 1500, 500, `hsl(${hue + 80}, 90%, 55%)`, 0.6)}
    </AbsoluteFill>
  );
};

const TopThirdText: React.FC<{ text: string; size: number; motion: boolean }> = ({
  text,
  size,
  motion,
}) => {
  const frame = useCurrentFrame(); // relative to the enclosing <Sequence>
  const { fps } = useVideoConfig();
  const opacity = interpolate(frame, [0, FADE_FRAMES], [0, 1], {
    extrapolateRight: "clamp",
  });

  let transform: string;
  if (motion) {
    const enter = spring({ frame, fps, config: { damping: 12, stiffness: 120 } });
    const y = interpolate(enter, [0, 1], [120, 0]);
    const float = Math.sin(frame / 18) * 8;
    const rotate = interpolate(enter, [0, 1], [-4, 0]);
    transform = `translateY(${y + float}px) rotate(${rotate}deg) scale(${0.85 + enter * 0.15})`;
  } else {
    transform = `scale(${interpolate(frame, [0, FADE_FRAMES], [0.92, 1], { extrapolateRight: "clamp" })})`;
  }

  return (
    <AbsoluteFill
      style={{
        height: "33.33%",
        justifyContent: "center",
        alignItems: "center",
        padding: "0 70px",
      }}
    >
      <div
        style={{
          opacity,
          transform,
          fontFamily: "Inter, 'Helvetica Neue', Arial, sans-serif",
          fontWeight: 900,
          fontSize: size,
          lineHeight: 1.15,
          color: "white",
          textAlign: "center",
          backgroundColor: motion ? "rgba(255, 255, 255, 0.12)" : "rgba(0, 0, 0, 0.55)",
          border: motion ? "2px solid rgba(255,255,255,0.25)" : "none",
          borderRadius: 28,
          padding: "28px 40px",
          textShadow: "0 4px 16px rgba(0,0,0,0.6)",
        }}
      >
        {text}
      </div>
    </AbsoluteFill>
  );
};
