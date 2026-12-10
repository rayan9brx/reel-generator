// data/style.json: the style rules the script prompt and the reel follow. Always read through
// safeStyle, so a hand-edited or broken file can never push values outside the safe limits.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DEFAULT_STYLE, safeStyle, type ReelStyle } from "../src/scenes/style.ts";

export const dataDir = path.resolve(import.meta.dirname, "..", "data");
const styleFile = path.join(dataDir, "style.json");
mkdirSync(dataDir, { recursive: true });

/** The current style, or the default when there is no (readable) style.json yet. */
export function readStyle(): ReelStyle {
  if (!existsSync(styleFile)) return DEFAULT_STYLE;
  try {
    return safeStyle(JSON.parse(readFileSync(styleFile, "utf8")));
  } catch (err) {
    console.error("data/style.json is not valid JSON; using the default style.", err);
    return DEFAULT_STYLE;
  }
}

export function hasStyleFile(): boolean {
  return existsSync(styleFile);
}

export function writeStyle(style: ReelStyle): ReelStyle {
  const safe = safeStyle(style);
  writeJsonAtomic(styleFile, safe);
  return safe;
}

/** Writes via a temp file, so a crash never leaves half a JSON file behind. */
export function writeJsonAtomic(file: string, data: unknown) {
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2));
  renameSync(tmp, file);
}
