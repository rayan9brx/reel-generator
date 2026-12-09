import { Img, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { logo } from "../brand";
import { SAFE } from "./layout";

const D = 44;
/** The dot in logo.svg (viewBox 60 130 400 300): centre (118, 372), radius 46. */
const DOT = { cx: 118 - 60, cy: 372 - 130, r: 46, viewW: 400, viewH: 300 };

// Corners inside the safe zone, visited diagonally so every scene change moves the dot far.
const CORNERS = [
  { x: SAFE.left, y: SAFE.top },
  { x: SAFE.left + SAFE.width - D, y: SAFE.top + SAFE.height - D },
  { x: SAFE.left + SAFE.width - D, y: SAFE.top },
  { x: SAFE.left, y: SAFE.top + SAFE.height - D },
];

/** The Rezumo logo dot, cut from the logo file itself, gliding to a new corner on every scene. */
export const LogoDot: React.FC<{ starts: number[] }> = ({ starts }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  let idx = 0;
  starts.forEach((s, i) => {
    if (frame >= s) idx = i;
  });
  const to = CORNERS[idx % CORNERS.length]!;
  const from = CORNERS[(idx + CORNERS.length - 1) % CORNERS.length]!;
  const p = idx === 0 ? 1 : spring({ frame: frame - starts[idx]!, fps, config: { damping: 16, stiffness: 120 } });
  const x = from.x + (to.x - from.x) * p;
  const y = from.y + (to.y - from.y) * p;
  // A small squash while travelling.
  const stretch = 1 + Math.sin(Math.min(1, p) * Math.PI) * 0.25;

  const s = D / (DOT.r * 2);
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        width: D,
        height: D,
        borderRadius: "50%",
        overflow: "hidden",
        transform: `scale(${stretch}, ${2 - stretch})`,
      }}
    >
      <Img
        src={staticFile(logo.src)}
        style={{
          position: "absolute",
          width: DOT.viewW * s,
          height: DOT.viewH * s,
          left: -(DOT.cx - DOT.r) * s,
          top: -(DOT.cy - DOT.r) * s,
          maxWidth: "none",
        }}
      />
    </div>
  );
};
