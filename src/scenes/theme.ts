// Scene backgrounds and the colours that go with each. Only brand.ts colours.
import { alpha, colors } from "../brand";

export type ThemeName = "primary" | "dark" | "light";

export type Theme = {
  name: ThemeName;
  bg: string;
  fg: string;
  muted: string;
  /** Offset shadow behind big text. */
  offset: string;
  /** accentWord: the primary colour, either as the marker or as the text on a light marker. */
  markBg: string;
  markFg: string;
};

export const themes: Record<ThemeName, Theme> = {
  // Brand primary is near-black, so on it the accent word is primary text on a white marker.
  primary: {
    name: "primary",
    bg: colors.primary,
    fg: colors.surface,
    muted: alpha(colors.surface, 0.65),
    offset: colors.textSecondary,
    markBg: colors.surface,
    markFg: colors.primary,
  },
  dark: {
    name: "dark",
    bg: colors.textSecondary,
    fg: colors.surface,
    muted: alpha(colors.surface, 0.7),
    offset: colors.primary,
    markBg: colors.primary,
    markFg: colors.surface,
  },
  light: {
    name: "light",
    bg: colors.background,
    fg: colors.text,
    muted: colors.textSecondary,
    offset: colors.muted,
    markBg: colors.primary,
    markFg: colors.surface,
  },
};

const CYCLE: ThemeName[] = ["primary", "dark", "light"];

/** Alternates the three backgrounds; the end card is always light, and never follows a light scene. */
export function themeSequence(visuals: string[]): ThemeName[] {
  const out: ThemeName[] = visuals.map((v, i) => (v === "endCard" ? "light" : CYCLE[i % CYCLE.length]!));
  for (let i = 1; i < out.length; i++) {
    if (out[i] === out[i - 1]) out[i - 1] = out[i] === "light" ? "primary" : "light";
  }
  return out;
}
