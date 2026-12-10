import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { fonts, type } from "../brand";
import { AccentText } from "./AccentText";
import { fitLines } from "./fit";
import { CONTENT_W } from "./layout";
import type { SceneProps } from "./SceneProps";

const STAGGER = 6;

/** Three numbered rows sliding in from the left, one after another. */
export const List: React.FC<SceneProps> = ({ scene, theme }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const rows = scene.rows ?? [];
  const t = type.scene;
  const badge = t.fontSize * 1.15;
  const gap = t.fontSize * 0.4;
  const size = fitLines(rows, CONTENT_W - badge - gap, t.fontSize, t.minFontSize, t.fontWeight);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: size * 0.5, width: CONTENT_W, fontFamily: fonts.family }}>
      {rows.map((row, i) => {
        const s = spring({ frame: frame - 3 - i * STAGGER, fps, config: { damping: 15, stiffness: 150 } });
        return (
          <div
            key={i}
            style={{
              display: "flex",
              alignItems: "center",
              gap,
              transform: `translateX(${(1 - s) * -CONTENT_W}px)`,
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
                fontWeight: 800,
                fontSize: badge * 0.55,
              }}
            >
              {i + 1}
            </div>
            <AccentText
              text={row}
              accent={scene.accentWord}
              theme={theme}
              style={{ fontWeight: t.fontWeight, fontSize: size, lineHeight: t.lineHeight, color: theme.fg, overflowWrap: "break-word", minWidth: 0 }}
            />
          </div>
        );
      })}
    </div>
  );
};
