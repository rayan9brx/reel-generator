// Scene format shared by the script generator (server) and the reel. Plain TypeScript only:
// the server imports this file, so no Remotion or brand imports here.

export const SCENE_VISUALS = ["bigText", "card", "keywords", "score", "beforeAfter", "list", "endCard"] as const;
export type SceneVisual = (typeof SCENE_VISUALS)[number];

export type Chip = { word: string; found: boolean };

export type Scene = {
  /** Words on screen, 1–4. */
  text: string;
  /** What the voice says during this scene. */
  spoken: string;
  visual: SceneVisual;
  /** One word of the on-screen text to highlight. */
  accentWord?: string | null;
  /** keywords: chips, found = green, missing = red. */
  chips?: Chip[];
  /** score: 0–100. */
  score?: number | null;
  /** beforeAfter: red line, then green line. */
  before?: string | null;
  after?: string | null;
  /** list: three rows. */
  rows?: string[];
};

/** Never more than this many words on screen at once (the end card's fixed text aside). */
export const MAX_WORDS = 4;
export const SCENES_MIN = 10;
export const SCENES_MAX = 20;
/** The end card line, by language. Fixed text, so it may exceed MAX_WORDS. */
export const END_CARD_TEXT = { de: "Folg für mehr Bewerbungstipps", en: "Follow for more CV tips" } as const;

/** Picks the end card line in the scene's language (English if it reads English, else German). */
function endCardText(s: { text?: string; spoken?: string }): string {
  const all = `${s.text ?? ""} ${s.spoken ?? ""}`;
  if (/\bfollow\b/i.test(all)) return END_CARD_TEXT.en;
  if (/\bfolg/i.test(all)) return END_CARD_TEXT.de;
  return /\b(the|you|your|and|for|is|more)\b/i.test(all) ? END_CARD_TEXT.en : END_CARD_TEXT.de;
}

export function splitWords(s: string | null | undefined): string[] {
  return (s ?? "").trim().split(/\s+/).filter(Boolean);
}

function firstWords(s: string | null | undefined, max: number): string {
  return splitWords(s).slice(0, Math.max(0, max)).join(" ");
}

/** Brings a scene inside the on-screen word budget and fills in what its visual needs. */
export function sanitizeScene(s: Scene): Scene {
  const visual: SceneVisual = SCENE_VISUALS.includes(s.visual) ? s.visual : "bigText";
  const text = firstWords(s.text, MAX_WORDS) || firstWords(s.spoken, MAX_WORDS);
  const out: Scene = { text, spoken: (s.spoken ?? "").trim() || text, visual, accentWord: s.accentWord?.trim() || null };

  if (visual === "endCard") {
    out.text = endCardText(s);
  } else if (visual === "keywords") {
    const chips: Chip[] = [];
    let used = 0;
    for (const c of s.chips ?? []) {
      const n = splitWords(c.word).length;
      if (n === 0 || used + n > MAX_WORDS) continue;
      chips.push({ word: c.word.trim(), found: Boolean(c.found) });
      used += n;
    }
    // Without chips there is nothing to show: fall back to big text.
    if (chips.length === 0) return { ...out, visual: "bigText" };
    out.chips = chips;
  } else if (visual === "score") {
    const v = typeof s.score === "number" && Number.isFinite(s.score) ? s.score : 0;
    out.score = Math.round(Math.min(100, Math.max(0, v)));
    // The number takes one of the four word slots.
    out.text = firstWords(text, MAX_WORDS - 1);
  } else if (visual === "beforeAfter") {
    out.before = firstWords(s.before, MAX_WORDS) || text;
    out.after = firstWords(s.after, MAX_WORDS) || text;
  } else if (visual === "list") {
    const rows: string[] = [];
    let used = 0;
    for (const r of (s.rows?.length ? s.rows : splitWords(text)).slice(0, 3)) {
      const room = MAX_WORDS - used - (2 - rows.length); // leave at least one word per remaining row
      const row = firstWords(r, Math.min(2, room));
      if (!row) continue;
      rows.push(row);
      used += splitWords(row).length;
    }
    if (rows.length === 0) return { ...out, visual: "bigText" };
    out.rows = rows;
  }
  return out;
}

/** Sanitises every scene, caps the count and makes sure the reel ends on exactly one end card. */
export function normalizeScenes(scenes: Scene[]): Scene[] {
  const list = scenes.map(sanitizeScene).filter((s) => s.text || s.spoken);
  const body = list.filter((s) => s.visual !== "endCard").slice(0, SCENES_MAX - 1);
  // The hook is always big text: it is the one visual that shows its words from frame 0.
  if (body[0] && body[0].visual !== "bigText") body[0] = sanitizeScene({ ...body[0], visual: "bigText" });
  const end = list.findLast((s) => s.visual === "endCard");
  if (end) return [...body, end];
  // No end card: the last scene becomes one.
  const last = body.pop();
  return last ? [...body, { ...last, visual: "endCard", text: endCardText(last) }] : body;
}
