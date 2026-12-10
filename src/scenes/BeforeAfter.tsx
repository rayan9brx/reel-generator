import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { colors, fonts, shadow, type } from "../brand";
import { fitLines } from "./fit";
import { CONTENT_W, popSpring } from "./layout";
import type { SceneProps } from "./SceneProps";

/**
 * The weak line pops in red and gets struck through, then flips over to the improved line in
 * green. Only one of the two is on screen at a time.
 */
export const BeforeAfter: React.FC<SceneProps> = ({ scene, dur }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const before = scene.before ?? "";
  const after = scene.after ?? "";
  const t = type.scene;
  const padX = 36;
  const size = fitLines([before, after], CONTENT_W - 2 * padX, t.fontSize, t.minFontSize, t.fontWeight);

  const swap = Math.max(18, Math.round(dur * 0.45));
  const inBefore = spring({ frame, fps, config: popSpring });
  const strike = interpolate(frame, [swap - 14, swap - 4], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  // Flip: the before pill is replaced by the after pill turning in.
  const flip = spring({ frame: frame - swap, fps, config: { damping: 14, stiffness: 140 } });
  const showAfter = frame >= swap;

  const pill = (text: string, bg: string, transform: string, children?: React.ReactNode) => (
    <div
      style={{
        position: "relative",
        transform,
        maxWidth: CONTENT_W,
        padding: `${size * 0.3}px ${padX}px`,
        borderRadius: size * 0.45,
        backgroundColor: bg,
        color: colors.text,
        boxShadow: shadow,
        fontFamily: fonts.family,
        fontWeight: t.fontWeight,
        fontSize: size,
        lineHeight: t.lineHeight,
        textAlign: "center",
        overflowWrap: "break-word",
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
            height: Math.max(5, size * 0.08),
            marginTop: -Math.max(2.5, size * 0.04),
            borderRadius: 99,
            backgroundColor: colors.text,
            transform: `scaleX(${strike})`,
            transformOrigin: "left center",
          }}
        />,
      );
};
