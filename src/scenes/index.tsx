import { BeforeAfter } from "./BeforeAfter";
import { BigText } from "./BigText";
import { Card } from "./Card";
import { EndCard } from "./EndCard";
import { Keywords } from "./Keywords";
import { List } from "./List";
import { Score } from "./Score";
import type { SceneProps } from "./SceneProps";
import type { SceneVisual } from "./types";

const VIEWS: Record<SceneVisual, React.FC<SceneProps>> = {
  bigText: BigText,
  card: Card,
  keywords: Keywords,
  score: Score,
  beforeAfter: BeforeAfter,
  list: List,
  endCard: EndCard,
};

export const SceneView: React.FC<SceneProps> = (props) => {
  const View = VIEWS[props.scene.visual] ?? BigText;
  return <View {...props} />;
};

export { Grain } from "./Grain";
export { LogoDot } from "./LogoDot";
export { SceneShell } from "./SceneShell";
export { TRANSITION_FRAMES } from "./layout";
export { sceneTimeline } from "./timing";
export { themeSequence, themes } from "./theme";
