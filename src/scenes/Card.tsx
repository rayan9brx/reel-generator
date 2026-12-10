import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { alpha, colors, fonts, radius, shadow, type } from "../brand";
import { fitLines } from "./fit";
import { CONTENT_W, popSpring } from "./layout";
import type { SceneProps } from "./SceneProps";

const clean = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** A card (like a job ad or CV line) with the text typed in, caret and all. */
export const Card: React.FC<SceneProps> = ({ scene, theme, dur }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame, fps, config: popSpring });

  const t = type.small;
  const text = scene.text;
  const padX = 44;
  const size = fitLines([text], CONTENT_W - 2 * padX, t.fontSize, t.minFontSize, t.fontWeight);

  // Typing starts once the card has landed and finishes within the first 60% of the scene.
  const typeFrom = 8;
  const typeFrames = Math.max(8, Math.min(text.length * 2, Math.round(dur * 0.6) - typeFrom));
  const shown = Math.round(
    interpolate(frame, [typeFrom, typeFrom + typeFrames], [0, text.length], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    }),
  );
  const caretOn = Math.floor(frame / 8) % 2 === 0 || shown < text.length;
  const accent = scene.accentWord ? clean(scene.accentWord) : "";
  const bar = (width: string, mb: number) => (
    <div style={{ height: 12, width, borderRadius: 6, backgroundColor: alpha(colors.text, 0.1), marginBottom: mb }} />
  );

  return (
    <div
      style={{
        width: CONTENT_W,
        transform: `translateY(${(1 - enter) * 100}px) scale(${interpolate(enter, [0, 1], [0.85, 1])}) rotate(${(1 - enter) * -3}deg)`,
        backgroundColor: theme.card,
        borderRadius: radius.box,
        border: `2px solid ${colors.border}`,
        boxShadow: shadow,
        padding: `32px ${padX}px 40px`,
        fontFamily: fonts.family,
      }}
    >
      {/* Window chrome and placeholder lines: shape only, no words. */}
      <div style={{ display: "flex", gap: 10, marginBottom: 28 }}>
        {[colors.error, colors.muted, colors.success].map((c, i) => (
          <div key={i} style={{ width: 16, height: 16, borderRadius: "50%", backgroundColor: c }} />
        ))}
      </div>
      {bar("55%", 12)}
      {bar("80%", 32)}
      <div
        style={{
          fontSize: size,
          fontWeight: t.fontWeight,
          lineHeight: t.lineHeight,
          color: colors.text,
          minHeight: size * t.lineHeight,
          overflowWrap: "break-word",
        }}
      >
        {text
          .slice(0, shown)
          .split(/(\s+)/)
          .map((w, i) =>
            accent && clean(w) === accent ? (
              <span key={i} style={{ backgroundColor: theme.markBg, color: theme.markFg, borderRadius: 8, padding: "0 0.12em" }}>
                {w}
              </span>
            ) : (
              <span key={i}>{w}</span>
            ),
          )}
        <span
          style={{
            display: "inline-block",
            width: Math.max(3, Math.round(size * 0.08)),
            height: size,
            marginLeft: 4,
            verticalAlign: "bottom",
            backgroundColor: caretOn ? colors.primary : "transparent",
          }}
        />
      </div>
      <div style={{ marginTop: 32 }}>{bar("40%", 0)}</div>
    </div>
  );
};

