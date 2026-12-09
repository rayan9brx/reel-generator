import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { alpha, colors, fonts } from "../brand";
import { AccentText } from "./AccentText";
import { fitLines } from "./fit";
import { SAFE, popSpring } from "./layout";
import type { SceneProps } from "./SceneProps";

const R = 250;
const STROKE = 44;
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
  const labelSize = fitLines([scene.text], SAFE.width, 72, 44, 700);
  const size = (R + STROKE) * 2;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 48,
        transform: `scale(${interpolate(enter, [0, 1], [0.5, 1])})`,
        fontFamily: fonts.family,
      }}
    >
      <div style={{ position: "relative", width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: "rotate(-90deg)" }}>
          <circle cx={size / 2} cy={size / 2} r={R} fill="none" stroke={alpha(theme.fg, 0.15)} strokeWidth={STROKE} />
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
            fontSize: 190,
            letterSpacing: "-0.03em",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {value}
          <span style={{ fontSize: 90, marginLeft: 6, color: theme.muted }}>%</span>
        </div>
      </div>
      {scene.text && (
        <AccentText
          text={scene.text}
          accent={scene.accentWord}
          theme={theme}
          style={{ fontSize: labelSize, fontWeight: 700, color: theme.fg, textAlign: "center", whiteSpace: "nowrap" }}
        />
      )}
    </div>
  );
};
