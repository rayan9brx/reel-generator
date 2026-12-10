// One brand config for every reel. Dark mode only: the colours are Rezumo's dark-theme design
// tokens (ai-application-assistant/frontend/src/styles.scss, .theme-dark).
import { loadFont as loadJakarta } from "@remotion/google-fonts/PlusJakartaSans";

export const colors = {
  /**
   * Dark-theme --accent (= its --text). Only for accents: the highlighted word, markers, list
   * badges. Text on top of it uses onPrimary.
   */
  primary: "#E6EDF3",
  /** --button-text in the dark theme: dark text on a primary background. */
  onPrimary: "#0E1116",
  /** --bg */
  background: "#0E1116",
  /** --surface */
  surface: "#1A1A18",
  /** --surface-raised: color-mix(text 8%, surface) */
  surfaceRaised: "#2A2B2A",
  /** --border */
  border: "#262C36",
  /** --text */
  text: "#E6EDF3",
  /** --text-secondary */
  textSecondary: "#8B949E",
  /** --text-muted */
  muted: "#7D8590",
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

// 600 and 800, plus 700 for chips and cards (otherwise the browser would draw 700 with 800).
const jakarta = loadJakarta("normal", { weights: ["600", "700", "800"], subsets: ["latin", "latin-ext"] });

export const fonts = {
  family: `${jakarta.fontFamily}, system-ui, -apple-system, 'Segoe UI', sans-serif`,
} as const;

/** Subtle shadow for boxes. */
export const shadow = "0 4px 20px rgba(0, 0, 0, 0.35)";

/** Text sizes for a 1080×1920 frame. Text that doesn't fit maxWidth shrinks down to minFontSize. */
export const type = {
  /** bigText scenes. */
  big: { fontSize: 72, minFontSize: 56, fontWeight: 800, lineHeight: 1.1 },
  /** Normal scene text: list rows, score label, before/after, end card handle. */
  scene: { fontSize: 56, minFontSize: 44, fontWeight: 800, lineHeight: 1.15 },
  /** Cards and chips, and the end card's small line. */
  small: { fontSize: 40, minFontSize: 32, fontWeight: 700, lineHeight: 1.25 },
  maxWidth: 860,
} as const;

/** Path under /public, for staticFile(). The only logo source; shown exactly as the file is, never recoloured. */
export const logo = {
  src: "brand/logo.svg",
  /** Width in px on the end card. */
  endCardWidth: 220,
} as const;

/** Account handle shown on the end card. */
export const handle = "@your_handle";

/** TikTok UI covers the top, the bottom (caption, buttons) and the right edge. */
export const safeZone = { top: 120, bottom: 400, side: 80 } as const;

export const radius = {
  /** --radius-box */
  box: 28,
  /** --radius-card */
  card: 16,
} as const;
