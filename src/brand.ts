// One brand config for every reel. Colours and fonts are copied from the Rezumo frontend's
// design tokens (ai-application-assistant/frontend/src/styles.scss, light theme).
import { loadFont as loadFigtree } from "@remotion/google-fonts/Figtree";
import { loadFont as loadNewsreader } from "@remotion/google-fonts/Newsreader";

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
  /** The logo mark's own colour (logo.svg). */
  logo: "#5B4FD6",
} as const;

/** A colour from the palette at the given opacity (0–1). */
export function alpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

// Rezumo: Figtree for all text, Newsreader 500 for headlines. Heavier Figtree weights are loaded
// for captions, which need to read at a glance on a phone.
const figtree = loadFigtree("normal", { weights: ["500", "600", "700", "800"], subsets: ["latin", "latin-ext"] });
const newsreader = loadNewsreader("normal", { weights: ["500"], subsets: ["latin", "latin-ext"] });

export const fonts = {
  /** --font */
  body: `${figtree.fontFamily}, system-ui, -apple-system, 'Segoe UI', sans-serif`,
  /** --font-display (hook and end card) */
  display: `${newsreader.fontFamily}, Georgia, 'Times New Roman', serif`,
  displayWeight: 500,
  /** --display-tracking */
  displayTracking: "-0.01em",
} as const;

/** Path under /public, for staticFile(). Copied from Rezumo's public/brand/logo-mark.svg. */
export const logo = "brand/logo.svg";

export const caption = {
  fontFamily: fonts.body,
  fontWeight: 800,
  fontSize: 92,
  color: colors.surface,
  stroke: colors.primary,
  /** The word being spoken. Primary is near-black, so the active word swaps fill and stroke. */
  highlight: colors.primary,
  highlightStroke: colors.surface,
} as const;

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
