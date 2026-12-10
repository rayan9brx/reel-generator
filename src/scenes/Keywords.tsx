import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { colors, fonts, shadow, type } from "../brand";
import { fitLines } from "./fit";
import { CONTENT_W, popSpring } from "./layout";
import type { SceneProps } from "./SceneProps";

const STAGGER = 7;

/** Keyword chips popping in one by one: found in green with a tick, missing in red with a cross. */
export const Keywords: React.FC<SceneProps> = ({ scene }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const chips = scene.chips ?? [];
  const t = type.small;
  const padX = 32;
  const size = fitLines(
    chips.map((c) => c.word),
    CONTENT_W - 2 * padX - t.fontSize * 1.3,
    t.fontSize,
    t.minFontSize,
    t.fontWeight,
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 22, maxWidth: CONTENT_W }}>
      {chips.map((c, i) => {
        const s = spring({ frame: frame - 4 - i * STAGGER, fps, config: popSpring });
        return (
          <div
            key={i}
            style={{
              transform: `scale(${interpolate(s, [0, 1], [0.3, 1])}) rotate(${(1 - s) * (i % 2 ? 6 : -6)}deg)`,
              opacity: interpolate(s, [0, 0.3], [0, 1], { extrapolateRight: "clamp" }),
              display: "flex",
              alignItems: "center",
              gap: size * 0.35,
              padding: `${size * 0.3}px ${padX}px`,
              borderRadius: 999,
              backgroundColor: c.found ? colors.success : colors.error,
              color: colors.text,
              boxShadow: shadow,
              fontFamily: fonts.family,
              fontWeight: t.fontWeight,
              fontSize: size,
              lineHeight: 1.1,
              maxWidth: CONTENT_W,
              overflowWrap: "break-word",
            }}
          >
            <Mark found={c.found} size={size * 0.95} />
            {c.word}
          </div>
        );
      })}
    </div>
  );
};

/** Tick or cross, drawn (not a glyph), in a light circle. */
const Mark: React.FC<{ found: boolean; size: number }> = ({ found, size }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" style={{ flexShrink: 0 }}>
    <circle cx="12" cy="12" r="12" fill={colors.text} />
    <path
      d={found ? "M6.5 12.5 L10.5 16.5 L17.5 8.5" : "M8 8 L16 16 M16 8 L8 16"}
      fill="none"
      stroke={found ? colors.success : colors.error}
      strokeWidth={3.2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
