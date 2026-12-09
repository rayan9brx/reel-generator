import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { colors, fonts, shadow } from "../brand";
import { fitLines } from "./fit";
import { SAFE, popSpring } from "./layout";
import type { SceneProps } from "./SceneProps";

const WEIGHT = 800;

/**
 * The weak line pops in red and gets struck through, then flips over to the improved line in
 * green. Only one of the two is on screen at a time.
 */
export const BeforeAfter: React.FC<SceneProps> = ({ scene, dur }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const before = scene.before ?? "";
  const after = scene.after ?? "";
  const padX = 44;
  const size = fitLines([before, after], SAFE.width - 2 * padX, 110, 56, WEIGHT);

  const swap = Math.max(18, Math.round(dur * 0.45));
  const inBefore = spring({ frame, fps, config: popSpring });
  const strike = interpolate(frame, [swap - 14, swap - 4], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  // Flip: the before card turns away, the after card turns in.
  const flip = spring({ frame: frame - swap, fps, config: { damping: 14, stiffness: 140 } });
  const showAfter = frame >= swap;

  const pill = (text: string, bg: string, transform: string, children?: React.ReactNode) => (
    <div
      style={{
        position: "relative",
        transform,
        padding: `${size * 0.22}px ${padX}px`,
        borderRadius: size * 0.35,
        backgroundColor: bg,
        color: colors.surface,
        boxShadow: shadow,
        fontFamily: fonts.family,
        fontWeight: WEIGHT,
        fontSize: size,
        lineHeight: 1.05,
        whiteSpace: "nowrap",
        textAlign: "center",
      }}
    >
      {text}
      {children}
    </div>
  );

  return showAfter
    ? pill(after, colors.success, `perspective(1400px) rotateX(${(1 - flip) * -90}deg) scale(${interpolate(flip, [0, 1], [0.8, 1])})`)
    : pill(
        before,
        colors.error,
        `scale(${interpolate(inBefore, [0, 1], [0.4, 1])})`,
        <div
          style={{
            position: "absolute",
            left: padX * 0.6,
            right: padX * 0.6,
            top: "50%",
            height: Math.max(8, size * 0.09),
            marginTop: -Math.max(4, size * 0.045),
            borderRadius: 99,
            backgroundColor: colors.surface,
            transform: `scaleX(${strike})`,
            transformOrigin: "left center",
          }}
        />,
      );
};
