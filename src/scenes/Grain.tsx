import { AbsoluteFill, random, useCurrentFrame } from "remotion";

const TILE = 256;
// Grey fractal noise as a tile. Drawn once by the browser; only its position changes per frame.
const NOISE = `url("data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='${TILE}' height='${TILE}'>` +
    `<filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/>` +
    `<feColorMatrix type='saturate' values='0'/>` +
    // Stretch the contrast: raw fractal noise sits close to mid-grey and would barely show.
    `<feComponentTransfer><feFuncR type='linear' slope='2.4' intercept='-0.7'/><feFuncG type='linear' slope='2.4' intercept='-0.7'/>` +
    `<feFuncB type='linear' slope='2.4' intercept='-0.7'/></feComponentTransfer></filter>` +
    `<rect width='100%' height='100%' filter='url(#n)'/></svg>`,
)}")`;

/** Film grain over the whole reel: the noise tile jumps to a new random offset every frame. */
export const Grain: React.FC<{ opacity?: number }> = ({ opacity = 0.08 }) => {
  const frame = useCurrentFrame();
  const x = Math.floor(random(`grain-x-${frame}`) * TILE);
  const y = Math.floor(random(`grain-y-${frame}`) * TILE);
  return (
    <AbsoluteFill
      style={{
        pointerEvents: "none",
        opacity,
        backgroundImage: NOISE,
        backgroundSize: `${TILE}px ${TILE}px`,
        backgroundPosition: `${x}px ${y}px`,
      }}
    />
  );
};
