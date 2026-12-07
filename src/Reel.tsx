import {
  AbsoluteFill,
  OffthreadVideo,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import type { ReelScript } from "./types";

const HOOK_SEC = 2;
const OUTRO_SEC = 2;
const FADE_FRAMES = 6;

export const Reel: React.FC<ReelScript> = ({ hook, lines, screenClip }) => {
  const { fps, durationInFrames } = useVideoConfig();
  const hookFrames = HOOK_SEC * fps;
  const outroFrames = OUTRO_SEC * fps;
  const outroStart = durationInFrames - outroFrames;

  // Lines share the time between the hook and the outro evenly.
  const middleFrames = Math.max(0, outroStart - hookFrames);
  const perLine = lines.length > 0 ? Math.floor(middleFrames / lines.length) : 0;

  // Without a clip the text carries the video, so it gets more motion.
  const motion = !screenClip;

  return (
    <AbsoluteFill style={{ backgroundColor: "black" }}>
      {screenClip ? (
        <OffthreadVideo
          src={/^https?:\/\//.test(screenClip) ? screenClip : staticFile(screenClip)}
          muted
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      ) : (
        <GradientBackground />
      )}

      <Sequence durationInFrames={hookFrames} layout="none">
        <TopThirdText text={hook} size={96} motion={motion} />
      </Sequence>

      {perLine > 0 &&
        lines.map((line, i) => {
          const from = hookFrames + i * perLine;
          // Last line absorbs rounding leftovers so there is no gap before the outro.
          const dur = i === lines.length - 1 ? outroStart - from : perLine;
          return (
            <Sequence key={i} from={from} durationInFrames={dur} layout="none">
              <TopThirdText text={line} size={72} motion={motion} />
            </Sequence>
          );
        })}

      <Sequence from={outroStart} durationInFrames={outroFrames} layout="none">
        <TopThirdText text="Link in Bio · rezumo.eu" size={80} motion={motion} />
      </Sequence>
    </AbsoluteFill>
  );
};

const GradientBackground: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const angle = (t * 12) % 360;
  const hue = 225 + Math.sin(t * 0.4) * 25;

  const blob = (x: number, y: number, size: number, color: string, speed: number) => (
    <div
      style={{
        position: "absolute",
        left: x + Math.sin(t * speed) * 120,
        top: y + Math.cos(t * speed * 0.8) * 160,
        width: size,
        height: size,
        borderRadius: "50%",
        background: color,
        filter: "blur(120px)",
        opacity: 0.55,
      }}
    />
  );

  return (
    <AbsoluteFill
      style={{
        background: `linear-gradient(${angle}deg, hsl(${hue}, 70%, 18%), hsl(${hue + 50}, 75%, 32%), hsl(${hue + 110}, 70%, 22%))`,
        overflow: "hidden",
      }}
    >
      {blob(-100, 300, 700, `hsl(${hue + 160}, 90%, 55%)`, 0.5)}
      {blob(500, 1100, 800, `hsl(${hue + 20}, 90%, 60%)`, 0.35)}
      {blob(200, 1500, 500, `hsl(${hue + 80}, 90%, 55%)`, 0.6)}
    </AbsoluteFill>
  );
};

const TopThirdText: React.FC<{ text: string; size: number; motion: boolean }> = ({
  text,
  size,
  motion,
}) => {
  const frame = useCurrentFrame(); // relative to the enclosing <Sequence>
  const { fps } = useVideoConfig();
  const opacity = interpolate(frame, [0, FADE_FRAMES], [0, 1], {
    extrapolateRight: "clamp",
  });

  let transform: string;
  if (motion) {
    const enter = spring({ frame, fps, config: { damping: 12, stiffness: 120 } });
    const y = interpolate(enter, [0, 1], [120, 0]);
    const float = Math.sin(frame / 18) * 8;
    const rotate = interpolate(enter, [0, 1], [-4, 0]);
    transform = `translateY(${y + float}px) rotate(${rotate}deg) scale(${0.85 + enter * 0.15})`;
  } else {
    transform = `scale(${interpolate(frame, [0, FADE_FRAMES], [0.92, 1], { extrapolateRight: "clamp" })})`;
  }

  return (
    <AbsoluteFill
      style={{
        height: "33.33%",
        justifyContent: "center",
        alignItems: "center",
        padding: "0 70px",
      }}
    >
      <div
        style={{
          opacity,
          transform,
          fontFamily: "Inter, 'Helvetica Neue', Arial, sans-serif",
          fontWeight: 900,
          fontSize: size,
          lineHeight: 1.15,
          color: "white",
          textAlign: "center",
          backgroundColor: motion ? "rgba(255, 255, 255, 0.12)" : "rgba(0, 0, 0, 0.55)",
          border: motion ? "2px solid rgba(255,255,255,0.25)" : "none",
          borderRadius: 28,
          padding: "28px 40px",
          textShadow: "0 4px 16px rgba(0,0,0,0.6)",
        }}
      >
        {text}
      </div>
    </AbsoluteFill>
  );
};
