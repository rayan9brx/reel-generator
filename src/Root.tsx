import { Composition } from "remotion";
import { Reel } from "./Reel";
import type { ReelScript } from "./types";

export const FPS = 30;

const defaultProps: ReelScript = {
  id: "06",
  hook: "Passt dieser Lebenslauf zu dieser Stelle?",
  lines: ["Lebenslauf hochladen", "Stellenanzeige einfügen", "Match-Score in Sekunden"],
  screenClip: "clips/06.mp4",
  durationSec: 30,
};

export const RemotionRoot: React.FC = () => (
  <Composition
    id="Reel"
    component={Reel}
    width={1080}
    height={1920}
    fps={FPS}
    durationInFrames={defaultProps.durationSec * FPS}
    defaultProps={defaultProps}
    calculateMetadata={({ props }) => ({
      durationInFrames: Math.round(props.durationSec * FPS),
    })}
  />
);
