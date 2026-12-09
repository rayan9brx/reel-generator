import {
  AbsoluteFill,
  Easing,
  Html5Audio,
  Img,
  OffthreadVideo,
  Sequence,
  interpolate,
  random,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { alpha, backgroundGradient, caption, colors, fonts, gradient, logo, radius, safeZone, shadow, type } from "./brand";
import type { ReelScript } from "./types";

const HOOK_SEC = 2;
const OUTRO_SEC = 2;
const END_CARD_SEC = 1.5;
const FADE_FRAMES = 6;
const OUTRO_TITLE = "Link in Bio";
const OUTRO_URL = "rezumo.eu";
/** Something on screen changes at least this often (text punch, camera drift). */
const BEAT_SEC = 2.5;
/** Ramp time into and out of a screen-clip zoom. */
const ZOOM_RAMP_SEC = 0.6;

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

/** A zoom into part of the screen clip. */
export type ClipZoom = {
  /** Start, in seconds from the beginning of the reel. */
  at: number;
  /** Total length in seconds, ramps included. Default 2. */
  duration?: number;
  /** Focus point, 0–1 across the frame (0.5 / 0.5 = centre). */
  x: number;
  y: number;
  /** Zoom factor, e.g. 1.6. Clamped to 1–3. */
  scale: number;
};

export type ReelProps = ReelScript & { voice?: VoiceTrack | null; zooms?: ClipZoom[] | null };

type SlotKind = "hook" | "line" | "outro";
type Slot = { text: string; from: number; dur: number; kind: SlotKind; index: number };

export const Reel: React.FC<ReelProps> = ({ hook, lines, screenClip, voice, zooms }) => {
  const { fps, durationInFrames } = useVideoConfig();

  const slots = voice ? voiceSlots(hook, lines, voice, fps, durationInFrames) : evenSlots(hook, lines, fps, durationInFrames);

  // Without a clip the text carries the video, so it gets more motion.
  const motion = !screenClip;

  return (
    <AbsoluteFill style={{ backgroundColor: colors.background }}>
      {screenClip ? (
        <ZoomedClip
          src={/^https?:\/\//.test(screenClip) ? screenClip : staticFile(screenClip)}
          zooms={zooms ?? []}
        />
      ) : (
        <GradientBackground />
      )}

      {slots.map((s, i) =>
        s.dur > 0 ? (
          <Sequence key={i} from={s.from} durationInFrames={s.dur} layout="none">
            {s.kind === "outro" ? (
              <EndCard title={s.text} url={OUTRO_URL} />
            ) : (
              <TopThirdText text={s.text} kind={s.kind} index={s.index} motion={motion} />
            )}
          </Sequence>
        ) : null,
      )}

      {voice && (
        <>
          <Html5Audio src={voice.audioSrc} />
          <Captions words={voice.words} />
        </>
      )}

      {/* Corner logo until the end card, which shows the logo itself. */}
      <Sequence durationInFrames={slots[slots.length - 1]!.from} layout="none">
        <CornerLogo />
      </Sequence>

      <ProgressBar />
    </AbsoluteFill>
  );
};

/** Silent version: hook for 2 s, lines split evenly, outro for the last 2 s. */
function evenSlots(hook: string, lines: string[], fps: number, total: number): Slot[] {
  const hookFrames = HOOK_SEC * fps;
  const outroStart = total - OUTRO_SEC * fps;
  const perLine = lines.length > 0 ? Math.floor(Math.max(0, outroStart - hookFrames) / lines.length) : 0;

  const slots: Slot[] = [{ text: hook, from: 0, dur: hookFrames, kind: "hook", index: 0 }];
  if (perLine > 0) {
    lines.forEach((line, i) => {
      const from = hookFrames + i * perLine;
      // Last line absorbs rounding leftovers so there is no gap before the outro.
      const dur = i === lines.length - 1 ? outroStart - from : perLine;
      slots.push({ text: line, from, dur, kind: "line", index: i });
    });
  }
  slots.push({ text: OUTRO_TITLE, from: outroStart, dur: total - outroStart, kind: "outro", index: 0 });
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
    const kind: SlotKind = i === 0 ? "hook" : "line";
    return { text, from, dur: Math.max(0, to - from), kind, index: Math.max(0, i - 1) };
  });
  slots.push({ text: OUTRO_TITLE, from: outroStart, dur: total - outroStart, kind: "outro", index: 0 });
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
    // Split n words into ceil(n / max) groups of near-equal size: 3–4 words, except for parts
    // with fewer than 3 words (and 5-word parts, which become 3 + 2).
    const count = Math.ceil(segWords.length / caption.maxWords);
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
  const fontSize = fitCaptionSize(chunk.words.map((w) => w.word));

  return (
    <AbsoluteFill
      style={{
        top: "33.33%",
        height: "33.33%",
        justifyContent: "center",
        alignItems: "center",
        padding: `0 ${safeZone.side}px`,
      }}
    >
      <div
        style={{
          maxWidth: CAPTION_PILL_WIDTH,
          padding: `${CAPTION_PAD_Y}px ${CAPTION_PAD_X}px`,
          borderRadius: radius.box,
          backgroundColor: caption.pill,
          boxShadow: shadow,
          transform: `scale(${0.9 + pop * 0.1})`,
        }}
      >
        <div
          style={{
            // Hard stop at two lines; fitCaptionSize already shrinks long chunks to fit.
            display: "-webkit-box",
            WebkitBoxOrient: "vertical",
            WebkitLineClamp: caption.maxLines,
            overflow: "hidden",
            overflowWrap: "break-word",
            fontFamily: fonts.family,
            fontWeight: caption.fontWeight,
            fontSize,
            lineHeight: caption.lineHeight,
            color: caption.color,
            textAlign: "center",
          }}
        >
          {chunk.words.map((w, i) => {
            const isActive = i === active && t >= w.start;
            return (
              <span key={i}>
                {i > 0 && " "}
                <span
                  style={{
                    padding: "0 0.15em",
                    margin: "0 -0.15em",
                    borderRadius: 12,
                    color: isActive ? caption.highlight : caption.color,
                    backgroundColor: isActive ? caption.highlightBackground : "transparent",
                  }}
                >
                  {w.word}
                </span>
              </span>
            );
          })}
        </div>
      </div>
    </AbsoluteFill>
  );
};

const CAPTION_PAD_X = 32;
const CAPTION_PAD_Y = 16;
const CAPTION_PILL_WIDTH = 1080 - 2 * safeZone.side;
/** Rough average glyph width of Plus Jakarta Sans 700, in em. Slightly generous on purpose. */
const CAPTION_CHAR_EM = 0.6;

/** Largest caption size (down to caption.minFontSize) at which the words wrap into at most two lines. */
function fitCaptionSize(words: string[]): number {
  const width = CAPTION_PILL_WIDTH - 2 * CAPTION_PAD_X;
  return fitFontSize(words, width, caption.fontSize, caption.minFontSize, caption.maxLines, caption.fontWeight);
}

/** Largest size from `max` down to `min` at which the words wrap into at most `maxLines` lines. */
function fitFontSize(words: string[], width: number, max: number, min: number, maxLines: number, weight: number): number {
  for (let size = max; size > min; size -= 2) {
    if (wrappedLines(words, width, size, weight) <= maxLines) return size;
  }
  return min;
}

let measureCtx: CanvasRenderingContext2D | null | undefined;
/** Text width in px, measured with the real font; falls back to an estimate outside a browser. */
function textWidth(text: string, fontSize: number, weight: number): number {
  if (measureCtx === undefined) {
    measureCtx = typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : null;
  }
  if (!measureCtx) return text.length * fontSize * CAPTION_CHAR_EM;
  measureCtx.font = `${weight} ${fontSize}px ${fonts.family}`;
  return measureCtx.measureText(text).width;
}

function wrappedLines(words: string[], width: number, fontSize: number, weight: number): number {
  // Small safety margin for kerning differences between canvas and layout.
  width *= 0.97;
  const space = textWidth(" ", fontSize, weight);
  let lines = 1;
  let used = 0;
  for (const word of words) {
    const w = textWidth(word, fontSize, weight);
    if (used > 0 && used + space + w > width) {
      lines++;
      used = w;
    } else {
      used += (used > 0 ? space : 0) + w;
    }
    // A single word wider than the line breaks onto extra lines (overflow-wrap).
    if (used > width) {
      lines += Math.ceil(used / width) - 1;
      used %= width;
    }
  }
  return lines;
}

// ---------------------------------------------------------------------------
// Screen clip with zooms

const ZoomedClip: React.FC<{ src: string; zooms: ClipZoom[] }> = ({ src, zooms }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;

  // Idle drift: a slow push that changes direction every beat, so the clip never sits still.
  // The sine easing has zero speed at each beat boundary, so direction changes are smooth.
  const beat = Math.floor(t / BEAT_SEC);
  const p = Easing.inOut(Easing.sin)((t % BEAT_SEC) / BEAT_SEC);
  const from = driftState(beat);
  const to = driftState(beat + 1);
  let scale = lerp(from.s, to.s, p);
  let x = lerp(from.x, to.x, p);
  let y = lerp(from.y, to.y, p);

  // A scripted zoom takes over while it runs, blending in and out of the drift.
  let amount = 0;
  let active: ClipZoom | null = null;
  for (const z of zooms) {
    const a = zoomAmount(z, t);
    if (a > amount) {
      amount = a;
      active = z;
    }
  }
  if (active) {
    scale = lerp(scale, clamp(active.scale, 1, 3, 1.5), amount);
    x = lerp(x, clamp(active.x, 0, 1, 0.5), amount);
    y = lerp(y, clamp(active.y, 0, 1, 0.5), amount);
  }

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <OffthreadVideo
        src={src}
        muted
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          // Origin inside the frame and scale >= 1, so the edges never show.
          transformOrigin: `${x * 100}% ${y * 100}%`,
          transform: `scale(${scale})`,
        }}
      />
    </AbsoluteFill>
  );
};

function driftState(beat: number) {
  return {
    s: 1.03 + random(`drift-s-${beat}`) * 0.05,
    x: 0.35 + random(`drift-x-${beat}`) * 0.3,
    y: 0.35 + random(`drift-y-${beat}`) * 0.3,
  };
}

/** 0 outside the zoom, eases to 1 over ZOOM_RAMP_SEC, holds, eases back to 0 at the end. */
function zoomAmount(z: ClipZoom, t: number): number {
  const at = clamp(z.at, 0, Infinity, 0);
  const dur = Math.max(clamp(z.duration ?? 2, 0, 30, 2), ZOOM_RAMP_SEC * 2);
  if (t < at || t > at + dur) return 0;
  const ease = Easing.inOut(Easing.cubic);
  if (t < at + ZOOM_RAMP_SEC) return ease((t - at) / ZOOM_RAMP_SEC);
  if (t > at + dur - ZOOM_RAMP_SEC) return ease((at + dur - t) / ZOOM_RAMP_SEC);
  return 1;
}

function lerp(a: number, b: number, p: number) {
  return a + (b - a) * p;
}

/** Clamps v into [min, max]; non-numbers (bad script data) become `fallback`. */
function clamp(v: unknown, min: number, max: number, fallback: number): number {
  return typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
}

// ---------------------------------------------------------------------------
// Progress bar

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
          // Thin light edge so the near-black bar still shows on a dark screen clip.
          boxShadow: `0 2px 0 ${alpha(colors.surface, 0.7)}`,
        }}
      />
    </div>
  );
};

// ---------------------------------------------------------------------------
// Background and top-third text

const SHAPE_COUNT = 14;
const SHAPES = Array.from({ length: SHAPE_COUNT }, (_, i) => ({
  x: random(`shape-x-${i}`),
  y: random(`shape-y-${i}`),
  size: 40 + random(`shape-size-${i}`) * 110,
  rise: 25 + random(`shape-rise-${i}`) * 35, // px per second
  sway: 20 + random(`shape-sway-${i}`) * 40,
  spin: (random(`shape-spin-${i}`) - 0.5) * 40, // deg per second
  opacity: 0.08 + random(`shape-op-${i}`) * 0.1,
  kind: i % 3, // 0 ring, 1 rounded square, 2 dot
}));

/** Soft outlines drifting slowly upwards; they wrap around so the screen never empties. */
const FloatingShapes: React.FC<{ t: number }> = ({ t }) => {
  const { width, height } = useVideoConfig();
  return (
    <>
      {SHAPES.map((s, i) => {
        const travel = height + s.size * 2;
        const y = ((((s.y * travel - t * s.rise) % travel) + travel) % travel) - s.size;
        const x = s.x * width + Math.sin(t * 0.5 + i) * s.sway;
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: x - s.size / 2,
              top: y,
              width: s.size,
              height: s.size,
              opacity: s.opacity,
              borderRadius: s.kind === 1 ? s.size * 0.22 : "50%",
              border: s.kind === 2 ? "none" : `3px solid ${gradient.shapes}`,
              background: s.kind === 2 ? gradient.shapes : "transparent",
              transform: `rotate(${t * s.spin}deg) scale(${s.kind === 2 ? 0.35 : 1})`,
            }}
          />
        );
      })}
    </>
  );
};

const GradientBackground: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const angle = (t * 6) % 360;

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
        background: backgroundGradient(angle),
        overflow: "hidden",
      }}
    >
      {blob(-100, 300, 700, gradient.blobs[0], 0.5)}
      {blob(500, 1100, 800, gradient.blobs[1], 0.35)}
      {blob(200, 1500, 500, gradient.blobs[2], 0.6)}
      <FloatingShapes t={t} />
    </AbsoluteFill>
  );
};

/** Card tilt for each beat: 0 on entry, then alternating left/right. */
const beatTilt = (beat: number) => (beat <= 0 ? 0 : beat % 2 === 1 ? 1.5 : -1.5);
/** Extra scale of the beat punch. */
const PUNCH = 0.04;

const FRAME_W = 1080;
/** Widest a box may be so that, even mid-punch, it stays inside the side safe zones. */
const SAFE_W = FRAME_W - 2 * safeZone.side;
const CARD_W = Math.floor(SAFE_W / (1 + PUNCH));
const CARD_PAD_X = 24;
const CARD_PAD_Y = 24;
/** Logo height in the corner (the SVG is 4:3). */
const CORNER_LOGO_H = Math.round((logo.cornerWidth * 3) / 4);
/** Hook and lines sit below the corner logo, inside the top third. */
const TEXT_TOP = safeZone.top + CORNER_LOGO_H + 32;
const TEXT_BOTTOM = 640;

const TopThirdText: React.FC<{ text: string; kind: SlotKind; index: number; motion: boolean }> = ({
  text,
  kind,
  index,
  motion,
}) => {
  const frame = useCurrentFrame(); // relative to the enclosing <Sequence>
  const { fps } = useVideoConfig();
  const opacity = interpolate(frame, [0, FADE_FRAMES], [0, 1], {
    extrapolateRight: "clamp",
  });

  // Entrance: the hook pops in with a bounce, lines slide in from alternating sides.
  let enter: string;
  if (kind === "line") {
    const slide = spring({ frame, fps, config: { damping: 16, stiffness: 140 } });
    const dir = index % 2 === 0 ? -1 : 1;
    enter = `translateX(${(1 - slide) * dir * 700}px) rotate(${(1 - slide) * dir * 4}deg)`;
  } else {
    // Low damping overshoots past 1 and settles back: the bounce.
    const pop = spring({ frame, fps, config: { damping: 7, stiffness: 170, mass: 0.8 } });
    enter = `translateY(${(1 - pop) * 80}px) scale(${interpolate(pop, [0, 1], [0.3, 1])})`;
  }

  // Beat: every BEAT_SEC a quick punch and a tilt change, so long lines don't sit still.
  const beatFrames = Math.round(BEAT_SEC * fps);
  const beat = Math.floor(frame / beatFrames);
  const local = frame - beat * beatFrames;
  const punch = beat >= 1 ? interpolate(local, [0, 4, 14], [0, 1, 0], { extrapolateRight: "clamp" }) : 0;
  const settle = spring({ frame: local, fps, config: { damping: 18, stiffness: 160 } });
  const tilt = lerp(beatTilt(beat - 1), beatTilt(beat), beat >= 1 ? settle : 1);
  const float = motion ? Math.sin(frame / 18) * 8 : 0;

  const transform = `${enter} translateY(${float}px) scale(${1 + punch * PUNCH}) rotate(${tilt}deg)`;
  // The hook uses Rezumo's dark "ink" box; lines are white cards.
  const isHook = kind === "hook";
  const style = isHook ? type.hook : type.line;
  const fill = isHook ? colors.primary : colors.surface;
  const fg = isHook ? colors.surface : colors.text;
  // The border flashes on each beat: towards the text colour, so it shows on either card.
  const borderColor = punch > 0 ? alpha(fg, punch * 0.8) : isHook ? colors.primary : colors.border;

  const textW = Math.min(style.maxWidth, CARD_W - 2 * CARD_PAD_X);
  // Shrinks only when the text would not fit in its line limit at the full size.
  const fontSize = fitFontSize(text.split(/\s+/), textW, style.fontSize, style.minFontSize, style.maxLines, style.fontWeight);

  return (
    <div
      style={{
        position: "absolute",
        top: TEXT_TOP,
        height: TEXT_BOTTOM - TEXT_TOP,
        left: safeZone.side,
        right: safeZone.side,
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      <div
        style={{
          opacity,
          transform,
          maxWidth: CARD_W,
          padding: `${CARD_PAD_Y}px ${CARD_PAD_X}px`,
          backgroundColor: fill,
          border: `3px solid ${borderColor}`,
          borderRadius: radius.box,
          boxShadow: shadow,
        }}
      >
        <div
          style={{
            maxWidth: textW,
            display: "-webkit-box",
            WebkitBoxOrient: "vertical",
            WebkitLineClamp: style.maxLines,
            overflow: "hidden",
            overflowWrap: "break-word",
            fontFamily: fonts.family,
            fontWeight: style.fontWeight,
            fontSize,
            lineHeight: style.lineHeight,
            color: fg,
            textAlign: "center",
          }}
        >
          {text}
        </div>
      </div>
    </div>
  );
};

/** End card: big logo, "Link in Bio" and the URL, centred in the safe area. */
const EndCard: React.FC<{ title: string; url: string }> = ({ title, url }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({ frame, fps, config: { damping: 7, stiffness: 170, mass: 0.8 } });
  const opacity = interpolate(frame, [0, FADE_FRAMES], [0, 1], { extrapolateRight: "clamp" });

  return (
    <div
      style={{
        position: "absolute",
        inset: `${safeZone.top}px ${safeZone.side}px ${safeZone.bottom}px`,
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      <div
        style={{
          opacity,
          transform: `translateY(${(1 - pop) * 80}px) scale(${interpolate(pop, [0, 1], [0.3, 1])})`,
          maxWidth: SAFE_W,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 28,
          padding: "56px 64px",
          backgroundColor: colors.surface,
          borderRadius: radius.box,
          boxShadow: shadow,
          fontFamily: fonts.family,
          textAlign: "center",
        }}
      >
        <Logo width={logo.endCardWidth} />
        <div style={{ ...textStyle(type.hook), color: colors.text }}>{title}</div>
        <div style={{ ...textStyle(type.small), color: colors.textSecondary }}>{url}</div>
      </div>
    </div>
  );
};

function textStyle(s: { fontSize: number; fontWeight: number; lineHeight: number }) {
  return { fontSize: s.fontSize, fontWeight: s.fontWeight, lineHeight: s.lineHeight };
}

/** The logo file exactly as it is: no chip, no recolouring. */
const Logo: React.FC<{ width: number }> = ({ width }) => (
  <Img src={staticFile(logo.src)} style={{ width, height: "auto", display: "block" }} />
);

/** Small logo in the top-left corner, inside the safe zone. */
const CornerLogo: React.FC = () => {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, FADE_FRAMES * 2], [0, 1], { extrapolateRight: "clamp" });
  return (
    <div style={{ position: "absolute", top: safeZone.top, left: safeZone.side, opacity }}>
      <Logo width={logo.cornerWidth} />
    </div>
  );
};
