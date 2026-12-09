import type { Theme } from "./theme";
import type { Scene } from "./types";

export type SceneProps = {
  scene: Scene;
  theme: Theme;
  /** Frames this scene is the current one (without the overlap into the next). */
  dur: number;
};
