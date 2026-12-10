import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { fonts, type } from "../brand";
import { AccentText } from "./AccentText";
import { fitLines } from "./fit";
import { CONTENT_W, popSpring } from "./layout";
import type { SceneProps } from "./SceneProps";
import { splitWords } from "./types";

/** Splits words into two lines with the most even character count. */
function twoLines(text: string): string[] {
  const w = splitWords(text);
  if (w.length < 2) return [w.join(" ")];
  let best = 1;
  let bestDiff = Infinity;
  for (let i = 1; i < w.length; i++) {
    const diff = Math.abs(w.slice(0, i).join(" ").length - w.slice(i).join(" ").length);
    if (diff < bestDiff) [best, bestDiff] = [i, diff];
  }
  return [w.slice(0, best).join(" "), w.slice(best).join(" ")];
}

/** Stiff and quick: settles in about 5 frames (< 0.2 s at 30 fps), with a small overshoot. */
const hookSpring = { damping: 14, stiffness: 340, mass: 0.5 } as const;

export const BigText: React.FC<SceneProps> = ({ scene, theme, instant, style }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const upper = style?.typography.uppercase ?? false;
  const lines = twoLines(scene.text);
  const t = type.big;
  // The learned size replaces the brand default; long lines still shrink to fit (never below 40 px).
  const max = style?.typography.fontSizePx ?? t.fontSize;
  const min = Math.min(t.minFontSize, max - 8);
  const measured = upper ? lines.map((l) => l.toUpperCase()) : lines;
  const size = fitLines(measured, CONTENT_W, max, Math.max(40, min), t.fontWeight);
  const offset = Math.max(3, Math.round(size * 0.07));

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: size * 0.04, maxWidth: CONTENT_W }}>
      {lines.map((line, i) => {
        // The hook is on screen from frame 0 (it is the thumbnail) and only pops; other scenes rise in.
        const s = instant
          ? spring({ frame: frame - i, fps, config: hookSpring })
          : spring({ frame: frame - 3 - i * 4, fps, config: popSpring });
        return (
          <div
            key={i}
            style={{
              transform: instant
                ? `scale(${interpolate(s, [0, 1], [0.86, 1])})`
                : `translateY(${(1 - s) * 40}px) scale(${interpolate(s, [0, 1], [0.6, 1])})`,
              opacity: instant ? 1 : interpolate(s, [0, 0.4], [0, 1], { extrapolateRight: "clamp" }),
              fontFamily: fonts.family,
              fontWeight: t.fontWeight,
              fontSize: size,
              lineHeight: t.lineHeight,
              letterSpacing: "-0.01em",
              color: theme.fg,
              textAlign: "center",
              overflowWrap: "break-word",
              textShadow: `${offset}px ${offset}px 0 ${theme.offset}`,
              textTransform: upper ? "uppercase" : undefined,
            }}
          >
            <AccentText text={line} accent={scene.accentWord} theme={theme} />
          </div>
        );
      })}
    </div>
  );
};
