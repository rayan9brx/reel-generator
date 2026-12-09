import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { fonts } from "../brand";
import { AccentText } from "./AccentText";
import { fitLines } from "./fit";
import { SAFE, popSpring } from "./layout";
import type { SceneProps } from "./SceneProps";
import { splitWords } from "./types";

const WEIGHT = 800;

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

export const BigText: React.FC<SceneProps> = ({ scene, theme }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const lines = twoLines(scene.text);
  const size = fitLines(lines, SAFE.width, 190, 90, WEIGHT);
  const offset = Math.round(size * 0.06);

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: size * 0.02 }}>
      {lines.map((line, i) => {
        const s = spring({ frame: frame - 3 - i * 4, fps, config: popSpring });
        return (
          <div
            key={i}
            style={{
              transform: `translateY(${(1 - s) * 60}px) scale(${interpolate(s, [0, 1], [0.6, 1])})`,
              opacity: interpolate(s, [0, 0.4], [0, 1], { extrapolateRight: "clamp" }),
              fontFamily: fonts.family,
              fontWeight: WEIGHT,
              fontSize: size,
              lineHeight: 1.02,
              letterSpacing: "-0.02em",
              color: theme.fg,
              textAlign: "center",
              whiteSpace: "nowrap",
              textShadow: `${offset}px ${offset}px 0 ${theme.offset}`,
            }}
          >
            <AccentText text={line} accent={scene.accentWord} theme={theme} />
          </div>
        );
      })}
    </div>
  );
};
