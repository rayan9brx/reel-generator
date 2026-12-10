// Style rules learned from reference reels (data/style.json). Shared by the server (script prompt)
// and the reel. Plain TypeScript only: the server imports this file.

export const TEXT_POSITIONS = ["upper", "center", "lower"] as const;
export const TRANSITIONS = ["mixed", "wipe", "slide", "cut"] as const;

export type ReelStyle = {
  pacing: {
    /** Target length of one scene, in seconds. Also the longest a scene may stay on screen. */
    sceneSec: number;
    notes: string;
  };
  typography: {
    /** Big-text size in px on the 1080×1920 frame. */
    fontSizePx: number;
    position: (typeof TEXT_POSITIONS)[number];
    uppercase: boolean;
    notes: string;
  };
  motion: {
    transition: (typeof TRANSITIONS)[number];
    notes: string;
  };
  hook: {
    patterns: string[];
    notes: string;
  };
  /** How many reference analyses the rules were merged from. */
  basedOn: number;
  updatedAt: string;
};

/** The safe ranges: style values outside them are clamped. */
export const STYLE_LIMITS = {
  fontSizePx: { min: 40, max: 90 },
  sceneSec: { min: 1, max: 3 },
} as const;

/** The reel as it was before any references: used when data/style.json is missing. */
export const DEFAULT_STYLE: ReelStyle = {
  pacing: { sceneSec: 2.5, notes: "" },
  typography: { fontSizePx: 72, position: "center", uppercase: false, notes: "" },
  motion: { transition: "mixed", notes: "" },
  hook: { patterns: [], notes: "" },
  basedOn: 0,
  updatedAt: "",
};

const clamp = (v: unknown, lim: { min: number; max: number }, fallback: number) => {
  const n = typeof v === "number" && Number.isFinite(v) ? v : fallback;
  return Math.min(lim.max, Math.max(lim.min, n));
};
const text = (v: unknown, max = 400) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const oneOf = <T extends string>(v: unknown, list: readonly T[], fallback: T): T =>
  list.includes(v as T) ? (v as T) : fallback;

/** Any input (a file, Claude's output, a request body) turned into a style within the safe limits. */
export function safeStyle(input: unknown): ReelStyle {
  const s = (input && typeof input === "object" ? input : {}) as Record<string, Record<string, unknown> | undefined>;
  const d = DEFAULT_STYLE;
  const raw = s as unknown as Record<string, unknown>;
  return {
    pacing: {
      sceneSec: Math.round(clamp(s.pacing?.sceneSec, STYLE_LIMITS.sceneSec, d.pacing.sceneSec) * 10) / 10,
      notes: text(s.pacing?.notes),
    },
    typography: {
      fontSizePx: Math.round(clamp(s.typography?.fontSizePx, STYLE_LIMITS.fontSizePx, d.typography.fontSizePx)),
      position: oneOf(s.typography?.position, TEXT_POSITIONS, d.typography.position),
      uppercase: s.typography?.uppercase === true,
      notes: text(s.typography?.notes),
    },
    motion: {
      transition: oneOf(s.motion?.transition, TRANSITIONS, d.motion.transition),
      notes: text(s.motion?.notes),
    },
    hook: {
      patterns: (Array.isArray(s.hook?.patterns) ? (s.hook.patterns as unknown[]) : [])
        .map((p) => text(p, 160))
        .filter(Boolean)
        .slice(0, 8),
      notes: text(s.hook?.notes),
    },
    basedOn: typeof raw.basedOn === "number" && raw.basedOn >= 0 ? Math.floor(raw.basedOn) : 0,
    updatedAt: text(raw.updatedAt, 40),
  };
}
