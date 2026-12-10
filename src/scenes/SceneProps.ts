import type { ReelStyle } from "./style";
import type { Theme } from "./theme";
import type { Scene } from "./types";

export type SceneProps = {
  scene: Scene;
  theme: Theme;
  /** Frames this scene is the current one (without the overlap into the next). */
  dur: number;
  /** The hook: words fully visible on frame 0 and popped in within 0.2 s, no entry delay. */
  instant?: boolean;
  /** Learned style rules (already within safe limits). */
  style?: ReelStyle;
};
