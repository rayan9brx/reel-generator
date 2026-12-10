import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from "remotion";
import { alpha, colors } from "../brand";
import { SAFE, TRANSITION_FRAMES } from "./layout";
import type { ReelStyle } from "./style";
import type { Theme } from "./theme";

type ShellProps = { index: number; theme: Theme; dur: number; last: boolean; style?: ReelStyle; children: React.ReactNode };

/** Where the content sits vertically inside the safe zone, per style.typography.position. */
const ALIGN = { upper: "flex-start", center: "center", lower: "flex-end" } as const;

/**
 * Full-screen background for one scene. It enters over the previous scene with a colour wipe
 * (odd scenes) or a slide up (even scenes); the style can make it all wipes, all slides or hard
 * cuts. Its content fades out while the next one enters, so two scenes' words are never on screen
 * together. The background carries a slowly moving glow
 * and the content drifts and zooms slightly, so no frame is ever static.
 */
export const SceneShell: React.FC<ShellProps> = ({ index, theme, dur, last, style, children }) => {
  const transition = style?.motion.transition ?? "mixed";
  const frame = useCurrentFrame();
  const p =
    index === 0 || transition === "cut"
      ? 1
      : interpolate(frame, [0, TRANSITION_FRAMES], [0, 1], {
          extrapolateRight: "clamp",
          easing: Easing.inOut(Easing.cubic),
        });
  const wipe = transition === "wipe" || (transition === "mixed" && index % 2 === 1);
  // Wipes alternate direction too: left-to-right, then right-to-left.
  const fromLeft = transition === "wipe" ? index % 2 === 1 : index % 4 === 1;
  const entry: React.CSSProperties = wipe
    ? { clipPath: fromLeft ? `inset(0 ${(1 - p) * 100}% 0 0)` : `inset(0 0 0 ${(1 - p) * 100}%)` }
    : { transform: `translateY(${(1 - p) * 100}%)` };

  const exit = last
    ? 1
    : interpolate(frame, [dur, dur + Math.round(TRANSITION_FRAMES * 0.6)], [1, 0], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      });

  // Slow push-in plus a gentle sideways drift whose direction alternates per scene.
  const life = Math.max(1, dur + TRANSITION_FRAMES);
  const zoom = interpolate(frame, [0, life], [1, 1.045], { extrapolateRight: "clamp" });
  const side = index % 2 === 0 ? 1 : -1;
  const driftX = interpolate(frame, [0, life], [-10 * side, 10 * side], { extrapolateRight: "clamp" });
  const driftY = interpolate(frame, [0, life], [8, -8], { extrapolateRight: "clamp" });

  return (
    <AbsoluteFill style={{ backgroundColor: theme.bg, overflow: "hidden", ...entry }}>
      <Glow frame={frame} seed={index} />
      <div
        style={{
          position: "absolute",
          top: SAFE.top,
          left: SAFE.left,
          width: SAFE.width,
          height: SAFE.height,
          display: "flex",
          alignItems: ALIGN[style?.typography.position ?? "center"],
          justifyContent: "center",
          // Upper/lower thirds keep some air to the safe-zone edge.
          padding: style?.typography.position === "center" || !style ? 0 : "12% 0",
          boxSizing: "border-box",
          opacity: exit,
          transform: `translate(${driftX}px, ${driftY}px) scale(${zoom})`,
        }}
      >
        {children}
      </div>
    </AbsoluteFill>
  );
};

/** Two soft light blobs wandering across the dark background, breathing slightly. */
const Glow: React.FC<{ frame: number; seed: number }> = ({ frame, seed }) => {
  // Each scene starts its blobs somewhere else, so consecutive scenes never look alike.
  const t = frame + seed * 47;
  const ax = 50 + 30 * Math.sin(t / 55);
  const ay = 38 + 20 * Math.cos(t / 70);
  const bx = 50 - 28 * Math.sin(t / 80 + 1.7);
  const by = 70 + 16 * Math.sin(t / 60 + 0.6);
  const breathe = 0.85 + 0.15 * Math.sin(t / 25);
  return (
    <AbsoluteFill
      style={{
        opacity: breathe,
        background: [
          `radial-gradient(circle at ${ax}% ${ay}%, ${alpha(colors.primary, 0.11)} 0%, transparent 45%)`,
          `radial-gradient(circle at ${bx}% ${by}%, ${alpha(colors.primary, 0.07)} 0%, transparent 40%)`,
        ].join(", "),
      }}
    />
  );
};
