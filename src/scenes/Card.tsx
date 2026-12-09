import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { alpha, colors, fonts, radius, shadow } from "../brand";
import { themes } from "./theme";
import { fitLines } from "./fit";
import { SAFE, popSpring } from "./layout";
import type { SceneProps } from "./SceneProps";
import { splitWords } from "./types";

const WEIGHT = 700;

/** White card (like a job ad or CV) with the text typed in, caret and all. */
export const Card: React.FC<SceneProps> = ({ scene, dur }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame, fps, config: popSpring });

  const text = scene.text;
  const cardW = SAFE.width;
  const padX = 56;
  const size = Math.min(84, fitLines(splitWords(text).length > 2 ? halves(text) : [text], cardW - 2 * padX, 84, 52, WEIGHT));

  // Typing starts once the card has landed and finishes within the first 60% of the scene.
  const typeFrom = 8;
  const typeFrames = Math.max(8, Math.min(text.length * 2, Math.round(dur * 0.6) - typeFrom));
  const shown = Math.round(interpolate(frame, [typeFrom, typeFrom + typeFrames], [0, text.length], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  }));
  const caretOn = Math.floor(frame / 8) % 2 === 0 || shown < text.length;

  // The card is always white, so its text and accent follow the light theme.
  const light = themes.light;
  const accent = scene.accentWord?.toLowerCase();
  const typed = text.slice(0, shown);

  return (
    <div
      style={{
        width: cardW,
        transform: `translateY(${(1 - enter) * 120}px) scale(${interpolate(enter, [0, 1], [0.85, 1])}) rotate(${(1 - enter) * -3}deg)`,
        backgroundColor: colors.surface,
        borderRadius: radius.box,
        border: `2px solid ${colors.border}`,
        boxShadow: shadow,
        padding: `40px ${padX}px 56px`,
        fontFamily: fonts.family,
      }}
    >
      {/* Window chrome and placeholder lines: shape only, no words. */}
      <div style={{ display: "flex", gap: 12, marginBottom: 36 }}>
        {[colors.error, colors.muted, colors.success].map((c, i) => (
          <div key={i} style={{ width: 22, height: 22, borderRadius: "50%", backgroundColor: c }} />
        ))}
      </div>
      <div style={{ height: 18, width: "55%", borderRadius: 9, backgroundColor: colors.secondary, marginBottom: 16 }} />
      <div style={{ height: 18, width: "80%", borderRadius: 9, backgroundColor: colors.secondary, marginBottom: 44 }} />
      <div style={{ fontSize: size, fontWeight: WEIGHT, lineHeight: 1.15, color: colors.text, minHeight: size * 1.15 }}>
        {typed.split(/(\s+)/).map((w, i) =>
          accent && w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "") === accent.replace(/[^\p{L}\p{N}]/gu, "") ? (
            <span key={i} style={{ backgroundColor: light.markBg, color: light.markFg, borderRadius: 10, padding: "0 0.1em" }}>
              {w}
            </span>
          ) : (
            <span key={i}>{w}</span>
          ),
        )}
        <span
          style={{
            display: "inline-block",
            width: Math.round(size * 0.08),
            height: size,
            marginLeft: 6,
            verticalAlign: "bottom",
            backgroundColor: caretOn ? colors.primary : "transparent",
          }}
        />
      </div>
      <div style={{ height: 18, width: "40%", borderRadius: 9, backgroundColor: alpha(colors.primary, 0.08), marginTop: 44 }} />
    </div>
  );
};

function halves(text: string): string[] {
  const w = splitWords(text);
  const mid = Math.ceil(w.length / 2);
  return [w.slice(0, mid).join(" "), w.slice(mid).join(" ")];
}
