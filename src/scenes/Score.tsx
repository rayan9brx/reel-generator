import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { alpha, colors, fonts, type } from "../brand";
import { AccentText } from "./AccentText";
import { fitLines } from "./fit";
import { CONTENT_W, popSpring } from "./layout";
import type { SceneProps } from "./SceneProps";

const R = 190;
const STROKE = 32;
const C = 2 * Math.PI * R;

/** Circular meter counting up to scene.score, label underneath. */
export const Score: React.FC<SceneProps> = ({ scene, theme, dur }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const target = scene.score ?? 0;
  const enter = spring({ frame, fps, config: popSpring });

  const countFrames = Math.max(12, Math.min(Math.round(fps * 1.4), Math.round(dur * 0.6)));
  const p = interpolate(frame, [6, 6 + countFrames], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const value = Math.round(target * p);
  const color = target >= 50 ? colors.success : colors.error;
  const t = type.scene;
  const labelSize = fitLines([scene.text], CONTENT_W, t.fontSize, t.minFontSize, t.fontWeight);
  const size = (R + STROKE) * 2;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 40,
        transform: `scale(${interpolate(enter, [0, 1], [0.5, 1])})`,
        fontFamily: fonts.family,
      }}
    >
      <div style={{ position: "relative", width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: "rotate(-90deg)" }}>
          <circle cx={size / 2} cy={size / 2} r={R} fill="none" stroke={alpha(theme.fg, 0.12)} strokeWidth={STROKE} />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={R}
            fill="none"
            stroke={color}
            strokeWidth={STROKE}
            strokeLinecap="round"
            strokeDasharray={C}
            strokeDashoffset={C * (1 - (target / 100) * p)}
          />
        </svg>
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: theme.fg,
            fontWeight: 800,
            fontSize: 132,
            letterSpacing: "-0.03em",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {value}
          <span style={{ fontSize: 64, marginLeft: 4, color: theme.muted }}>%</span>
        </div>
      </div>
      {scene.text && (
        <AccentText
          text={scene.text}
          accent={scene.accentWord}
          theme={theme}
          style={{
            fontSize: labelSize,
            fontWeight: t.fontWeight,
            lineHeight: t.lineHeight,
            color: theme.fg,
            textAlign: "center",
            maxWidth: CONTENT_W,
            overflowWrap: "break-word",
          }}
        />
      )}
    </div>
  );
};
