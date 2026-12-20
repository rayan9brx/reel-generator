// data/rules.json: persistent "from now on…" rules. Active rules go into every script prompt
// (server/script.ts); sound, design and voice rules also carry effects the server applies to the
// composition props (server/index.ts). No Claude code here, so script.ts can import it.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { safeStyle, TEXT_POSITIONS, TRANSITIONS, type ReelStyle } from "../src/scenes/style.ts";
import { dataDir, writeJsonAtomic } from "./styleFile.ts";

export const RULE_CATEGORIES = ["script", "voice", "sound", "design", "objects"] as const;
export type RuleCategory = (typeof RULE_CATEGORIES)[number];

/** Style values a design rule may set; anything else in the style stays as learned. */
export type StyleOverride = {
  fontSizePx?: number;
  position?: (typeof TEXT_POSITIONS)[number];
  uppercase?: boolean;
  transition?: (typeof TRANSITIONS)[number];
  sceneSec?: number;
};

/** What a rule does beyond the prompt. */
export type RuleEffects = {
  /** Sound effect names never to play; "all" turns every sound effect off. */
  disabledSfx?: string[];
  /** Voice to use for new reels. */
  voice?: "male" | "female";
  style?: StyleOverride;
};

export type Rule = {
  id: string;
  text: string;
  category: RuleCategory;
  active: boolean;
  createdAt: string;
  effects?: RuleEffects;
};

const rulesFile = path.join(dataDir, "rules.json");
export const MAX_RULES = 100;
export const MAX_RULE_TEXT = 300;

export function readRules(): Rule[] {
  if (!existsSync(rulesFile)) return [];
  try {
    const data = JSON.parse(readFileSync(rulesFile, "utf8")) as unknown;
    return Array.isArray(data) ? data.map(cleanRule).filter((r): r is Rule => r !== null) : [];
  } catch (err) {
    console.error("data/rules.json is not valid JSON; no rules are applied.", err);
    return [];
  }
}

export function writeRules(rules: Rule[]): void {
  writeJsonAtomic(rulesFile, rules.slice(0, MAX_RULES));
}

export function activeRules(): Rule[] {
  return readRules().filter((r) => r.active);
}

/** A rule from the file (possibly hand-edited), or null if it is not usable. */
function cleanRule(input: unknown): Rule | null {
  if (!input || typeof input !== "object") return null;
  const r = input as Record<string, unknown>;
  const text = typeof r.text === "string" ? r.text.trim().slice(0, MAX_RULE_TEXT) : "";
  const category = RULE_CATEGORIES.find((c) => c === r.category);
  if (typeof r.id !== "string" || !text || !category) return null;
  return {
    id: r.id,
    text,
    category,
    active: r.active !== false,
    createdAt: typeof r.createdAt === "string" ? r.createdAt : "",
    effects: cleanEffects(r.effects),
  };
}

export function cleanEffects(input: unknown): RuleEffects | undefined {
  if (!input || typeof input !== "object") return undefined;
  const e = input as Record<string, unknown>;
  const out: RuleEffects = {};
  if (Array.isArray(e.disabledSfx)) {
    const names = e.disabledSfx.filter((n): n is string => typeof n === "string" && /^[a-z0-9_-]+$/i.test(n));
    if (names.length) out.disabledSfx = [...new Set(names)];
  }
  if (e.voice === "male" || e.voice === "female") out.voice = e.voice;
  if (e.style && typeof e.style === "object") {
    const s = e.style as Record<string, unknown>;
    const style: StyleOverride = {};
    if (typeof s.fontSizePx === "number" && Number.isFinite(s.fontSizePx)) style.fontSizePx = s.fontSizePx;
    const position = TEXT_POSITIONS.find((p) => p === s.position);
    if (position) style.position = position;
    if (typeof s.uppercase === "boolean") style.uppercase = s.uppercase;
    const transition = TRANSITIONS.find((t) => t === s.transition);
    if (transition) style.transition = transition;
    if (typeof s.sceneSec === "number" && Number.isFinite(s.sceneSec)) style.sceneSec = s.sceneSec;
    if (Object.keys(style).length) out.style = style;
  }
  return Object.keys(out).length ? out : undefined;
}

/** Sound effect names the active rules turn off ("all" = every one). */
export function disabledSfx(rules: Rule[] = activeRules()): Set<string> {
  return new Set(rules.flatMap((r) => r.effects?.disabledSfx ?? []));
}

/** The voice the newest active rule asks for, if any. */
export function ruleVoice(rules: Rule[] = activeRules()): "male" | "female" | undefined {
  return rules.findLast((r) => r.effects?.voice)?.effects?.voice;
}

/** The style with the active design rules on top (newer rules win), clamped to the safe limits. */
export function styleWithRules(style: ReelStyle, rules: Rule[] = activeRules()): ReelStyle {
  const o: StyleOverride = Object.assign({}, ...rules.map((r) => r.effects?.style ?? {}));
  return safeStyle({
    ...style,
    pacing: { ...style.pacing, ...(o.sceneSec !== undefined && { sceneSec: o.sceneSec }) },
    typography: {
      ...style.typography,
      ...(o.fontSizePx !== undefined && { fontSizePx: o.fontSizePx }),
      ...(o.position && { position: o.position }),
      ...(o.uppercase !== undefined && { uppercase: o.uppercase }),
    },
    motion: { ...style.motion, ...(o.transition && { transition: o.transition }) },
  });
}
