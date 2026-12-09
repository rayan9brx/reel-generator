// One brand config for every reel. Colours are copied from the Rezumo frontend's design tokens
// (ai-application-assistant/frontend/src/styles.scss, light theme).
import { loadFont as loadJakarta } from "@remotion/google-fonts/PlusJakartaSans";

export const colors = {
  /** --accent / --button-bg (stone-900): Rezumo's accent is near-black, the site has no brand hue. */
  primary: "#1C1B19",
  /** --accent-soft (stone-100): the light tint used for pills and soft highlights. */
  secondary: "#EFEDE8",
  /** --bg (stone-50) */
  background: "#F7F6F3",
  /** --surface */
  surface: "#FFFFFF",
  /** --border (stone-200) */
  border: "#E4E1DA",
  /** --text (stone-900) */
  text: "#1C1B19",
  /** --text-secondary (stone-600) */
  textSecondary: "#5E5B55",
  /** --text-muted (stone-500) */
  muted: "#9A968E",
  /** --success */
  success: "#16A34A",
  /** --danger */
  error: "#DC2626",
} as const;

/** A colour from the palette at the given opacity (0–1). */
export function alpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

// 600 and 800 as specified; 700 too, because captions use it and the browser would otherwise
// render 700 with the 800 face.
const jakarta = loadJakarta("normal", { weights: ["600", "700", "800"], subsets: ["latin", "latin-ext"] });

export const fonts = {
  family: `${jakarta.fontFamily}, system-ui, -apple-system, 'Segoe UI', sans-serif`,
} as const;

/** Subtle shadow for text and boxes over any background. */
export const shadow = "0 4px 20px rgba(0, 0, 0, 0.35)";

/** Text styles for a 1080×1920 frame. */
export const type = {
  // minFontSize: text that won't fit its line limit at fontSize shrinks down to this, never
  // further; only past that is it cut off.
  hook: { fontSize: 84, minFontSize: 50, fontWeight: 800, lineHeight: 1.1, maxLines: 2, maxWidth: 900 },
  /** On-screen lines after the hook. */
  line: { fontSize: 64, minFontSize: 48, fontWeight: 800, lineHeight: 1.15, maxLines: 3, maxWidth: 900 },
  /** Small text, e.g. the URL on the end card. */
  small: { fontSize: 44, fontWeight: 600, lineHeight: 1.2 },
} as const;

export const caption = {
  fontSize: 60,
  /** Smallest size a long chunk may shrink to so it still fits in two lines. */
  minFontSize: 44,
  fontWeight: 700,
  lineHeight: 1.2,
  maxLines: 2,
  /** Words shown at a time. */
  minWords: 3,
  maxWords: 4,
  color: colors.surface,
  /** Soft dark pill behind the words. */
  pill: alpha(colors.primary, 0.6),
  /**
   * The word being spoken is set in the primary colour. Primary is near-black, so it sits on a
   * light highlight to stay readable on the dark pill.
   */
  highlight: colors.primary,
  highlightBackground: colors.surface,
} as const;

/** Path under /public, for staticFile(). Shown exactly as the file is: never recoloured. */
export const logo = {
  src: "brand/logo.svg",
  /** Width in px. */
  cornerWidth: 90,
  endCardWidth: 220,
} as const;

/** TikTok UI covers the top, the bottom (caption, buttons) and the right edge. */
export const safeZone = { top: 120, bottom: 400, side: 80 } as const;

/** Background without a screen clip: Rezumo's warm neutrals (hero gradient: stone-100 → stone-50). */
export const gradient = {
  stops: [colors.secondary, colors.background, colors.border] as const,
  /** Soft blobs drifting over the gradient. */
  blobs: [colors.border, colors.surface, colors.muted] as const,
  /** Floating outline shapes. */
  shapes: colors.primary,
} as const;

/** linear-gradient() CSS for the background at the given angle. */
export function backgroundGradient(angleDeg: number): string {
  const [a, b, c] = gradient.stops;
  return `linear-gradient(${angleDeg}deg, ${a}, ${b} 50%, ${c})`;
}

export const radius = {
  /** --radius-box */
  box: 28,
  /** --radius-card */
  card: 16,
} as const;
