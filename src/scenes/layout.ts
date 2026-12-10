import { safeZone, type } from "../brand";

export const FRAME_W = 1080;
export const FRAME_H = 1920;
/** Content box inside the TikTok safe zones. */
export const SAFE = {
  top: safeZone.top,
  left: safeZone.side,
  width: FRAME_W - 2 * safeZone.side,
  height: FRAME_H - safeZone.top - safeZone.bottom,
};
/** Frames two scenes overlap while the next one wipes or slides in. */
export const TRANSITION_FRAMES = 10;

export const popSpring = { damping: 11, stiffness: 160, mass: 0.7 } as const;

/** Widest any text or box may be. */
export const CONTENT_W = Math.min(type.maxWidth, SAFE.width);
