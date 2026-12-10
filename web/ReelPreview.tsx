import { Player, Thumbnail } from "@remotion/player";
import { Reel } from "../src/Reel.tsx";
import { FPS } from "../src/Root.tsx";
import type { ReelProps } from "./types.ts";

const SIZE = { compositionWidth: 1080, compositionHeight: 1920, fps: FPS } as const;
/** Thumbnails show this frame: the hook has popped in fully by then. */
const THUMB_FRAME = 8;

const frames = (props: ReelProps) => Math.max(1, Math.round(props.durationSec * FPS));

/** Audio URLs written before the server used relative paths point at the API port; play them through the proxy. */
function forBrowser(props: ReelProps): ReelProps {
  const src = props.voice?.audioSrc;
  if (!src || !/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(src)) return props;
  return { ...props, voice: { ...props.voice!, audioSrc: new URL(src).pathname } };
}

/** The reel, played live in the browser with the Remotion Player: no MP4 needed. */
export function ReelPreview({ props }: { props: ReelProps }) {
  return (
    <Player
      component={Reel}
      inputProps={forBrowser(props)}
      durationInFrames={frames(props)}
      {...SIZE}
      controls
      allowFullscreen
      clickToPlay
      style={{ width: "100%", height: "100%" }}
    />
  );
}

export function ReelThumbnail({ props }: { props: ReelProps }) {
  return (
    <Thumbnail
      component={Reel}
      inputProps={props}
      durationInFrames={frames(props)}
      frameToDisplay={Math.min(THUMB_FRAME, frames(props) - 1)}
      {...SIZE}
      style={{ width: "100%", height: "100%" }}
    />
  );
}
