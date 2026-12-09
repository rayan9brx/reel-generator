import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from "remotion";
import { SAFE, TRANSITION_FRAMES } from "./layout";
import type { Theme } from "./theme";

/**
 * Full-screen background for one scene. It enters over the previous scene with a colour wipe
 * (odd scenes) or a slide up (even scenes), and its content fades out while the next one enters,
 * so two scenes' words are never on screen together.
 */
export const SceneShell: React.FC<{ index: number; theme: Theme; dur: number; last: boolean; children: React.ReactNode }> = ({
  index,
  theme,
  dur,
  last,
  children,
}) => {
  const frame = useCurrentFrame();
  const p =
    index === 0
      ? 1
      : interpolate(frame, [0, TRANSITION_FRAMES], [0, 1], {
          extrapolateRight: "clamp",
          easing: Easing.inOut(Easing.cubic),
        });
  const wipe = index % 2 === 1;
  // Wipes alternate direction too: left-to-right, then right-to-left.
  const fromLeft = index % 4 === 1;
  const entry: React.CSSProperties = wipe
    ? { clipPath: fromLeft ? `inset(0 ${(1 - p) * 100}% 0 0)` : `inset(0 0 0 ${(1 - p) * 100}%)` }
    : { transform: `translateY(${(1 - p) * 100}%)` };

  const exit = last
    ? 1
    : interpolate(frame, [dur, dur + Math.round(TRANSITION_FRAMES * 0.6)], [1, 0], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      });

  return (
    <AbsoluteFill style={{ backgroundColor: theme.bg, ...entry }}>
      <div
        style={{
          position: "absolute",
          top: SAFE.top,
          left: SAFE.left,
          width: SAFE.width,
          height: SAFE.height,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          opacity: exit,
        }}
      >
        {children}
      </div>
    </AbsoluteFill>
  );
};
