// Scene backgrounds and the colours that go with each. Dark mode only; only brand.ts colours.
import { alpha, colors } from "../brand";

export type ThemeName = "base" | "surface" | "raised";

export type Theme = {
  name: ThemeName;
  bg: string;
  fg: string;
  muted: string;
  /** Offset shadow behind big text: a faint echo of the primary colour. */
  offset: string;
  /** accentWord marker: primary background, dark text. */
  markBg: string;
  markFg: string;
  /** Cards: one step lighter or darker than the scene background, so they stand out. */
  card: string;
};

const shared = {
  fg: colors.text,
  muted: colors.textSecondary,
  offset: alpha(colors.primary, 0.22),
  markBg: colors.primary,
  markFg: colors.onPrimary,
};

export const themes: Record<ThemeName, Theme> = {
  base: { name: "base", bg: colors.background, card: colors.surfaceRaised, ...shared },
  surface: { name: "surface", bg: colors.surface, card: colors.surfaceRaised, ...shared },
  raised: { name: "raised", bg: colors.surfaceRaised, card: colors.surface, ...shared },
};

const CYCLE: ThemeName[] = ["base", "surface", "raised"];

/** Alternates the three dark backgrounds so every wipe is visible; the end card sits on the darkest. */
export function themeSequence(visuals: string[]): ThemeName[] {
  const out: ThemeName[] = visuals.map((v, i) => (v === "endCard" ? "base" : CYCLE[i % CYCLE.length]!));
  for (let i = 1; i < out.length; i++) {
    if (out[i] === out[i - 1]) out[i - 1] = out[i] === "base" ? "surface" : "base";
  }
  return out;
}
