import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { fonts } from "../brand";
import { AccentText } from "./AccentText";
import { fitLines } from "./fit";
import { SAFE } from "./layout";
import type { SceneProps } from "./SceneProps";

const WEIGHT = 800;
const STAGGER = 6;

/** Three numbered rows sliding in from the left, one after another. */
export const List: React.FC<SceneProps> = ({ scene, theme }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const rows = scene.rows ?? [];
  const size = fitLines(rows, SAFE.width - 180, 120, 60, WEIGHT);
  const badge = size * 1.05;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: size * 0.45, width: SAFE.width, fontFamily: fonts.family }}>
      {rows.map((row, i) => {
        const s = spring({ frame: frame - 3 - i * STAGGER, fps, config: { damping: 15, stiffness: 150 } });
        return (
          <div
            key={i}
            style={{
              display: "flex",
              alignItems: "center",
              gap: size * 0.4,
              transform: `translateX(${(1 - s) * -SAFE.width}px)`,
              opacity: interpolate(s, [0, 0.3], [0, 1], { extrapolateRight: "clamp" }),
            }}
          >
            <div
              style={{
                width: badge,
                height: badge,
                flexShrink: 0,
                borderRadius: "50%",
                backgroundColor: theme.markBg,
                color: theme.markFg,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: WEIGHT,
                fontSize: size * 0.6,
              }}
            >
              {i + 1}
            </div>
            <AccentText
              text={row}
              accent={scene.accentWord}
              theme={theme}
              style={{ fontWeight: WEIGHT, fontSize: size, lineHeight: 1.05, color: theme.fg, whiteSpace: "nowrap" }}
            />
          </div>
        );
      })}
    </div>
  );
};
