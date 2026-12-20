// Turns a free-text description into a ReelScript via the Claude API.
import { readdirSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { ReelScript } from "../src/types.ts";
import type { ReelStyle } from "../src/scenes/style.ts";
import { readStyle } from "./styleFile.ts";
import { activeRules, disabledSfx, styleWithRules, type Rule } from "./rulesFile.ts";
import {
  MAX_WORDS,
  SCENE_VISUALS,
  SCENES_MAX,
  SCENES_MIN,
  normalizeScenes,
  sanitizeScene,
  type Scene,
} from "../src/scenes/types.ts";

export type Language = "de" | "en";

/**
 * A script made of scenes. hook and lines carry each scene's spoken text (hook = scene 1), so the
 * voice-over speaks one timed part per scene and the rest of the app keeps working unchanged.
 */
export type SceneScript = ReelScript & { scenes: SfxScene[]; caption?: string; hashtags?: string[] };

/** A scene with an optional sound effect, played when the scene starts (src/Reel.tsx). */
export type SfxScene = Scene & { sfx?: string | null };

/**
 * Sound effects scripts may use: the files in public/audio/sfx/ (made by `npm run make-sfx`), each
 * named by its file name without extension. Read once at startup.
 */
export const SFX_NAMES: string[] = (() => {
  try {
    const names = readdirSync(new URL("../public/audio/sfx/", import.meta.url))
      .filter((f) => /\.(wav|mp3|ogg|m4a)$/i.test(f))
      .map((f) => f.replace(/\.[^.]+$/, ""))
      .filter((n) => /^[a-z0-9_-]+$/i.test(n));
    return [...new Set(names)].sort();
  } catch {
    return [];
  }
})();

/** What the sounds made by make-sfx are for; other files in the folder go by their name alone. */
const SFX_HINTS: Record<string, string> = {
  whoosh: "a fast swoosh, for a hard transition or a new topic",
  pop: "a light pop, when keyword chips or list rows appear",
  click: "a short click, for a small reveal or a score",
  ding: "a bell, for an important point to remember",
  success: "a short happy chime, for a tip, the improved line or the payoff",
  error: "a low soft buzz, for a mistake, a weak CV line or a myth",
  typing: "keyboard typing, for a card whose text is typed",
};

/** A scene's sfx if it names a sound in the catalog, else null. */
export function cleanSfx(sfx: unknown): string | null {
  return typeof sfx === "string" && SFX_NAMES.includes(sfx) ? sfx : null;
}

/**
 * normalizeScenes rebuilds each scene and drops the fields it doesn't know, sfx among them. This puts
 * each raw scene's sfx back on the normalized scene with the same spoken text (in order, so repeated
 * phrases pair up one to one).
 */
export function withSfx(raw: SfxScene[], normalized: Scene[]): SfxScene[] {
  const used = new Set<number>();
  const keys = raw.map((s) => sanitizeScene(s).spoken);
  return normalized.map((s) => {
    const i = keys.findIndex((k, j) => !used.has(j) && k === s.spoken);
    if (i < 0) return s;
    used.add(i);
    const sfx = cleanSfx(raw[i]!.sfx);
    return sfx ? { ...s, sfx } : s;
  });
}

/** TikTok post text that goes with a reel. */
export type Caption = { caption: string; hashtags: string[] };
export const CAPTION_MAX = 150;
export const HASHTAG_COUNT = 5;

export const MODEL = "claude-sonnet-5-5";
const MIN_SEC = 20;
const MAX_SEC = 45;
/** Speaking rate of the voice-over at ElevenLabs speed 1.1 (see voice.ts). */
const WPS = 2.75;

const SceneSchema = z.object({
  text: z.string(),
  spoken: z.string(),
  visual: z.enum(SCENE_VISUALS),
  accentWord: z.string().nullable(),
  chips: z.array(z.object({ word: z.string(), found: z.boolean() })),
  score: z.number().nullable(),
  before: z.string().nullable(),
  after: z.string().nullable(),
  rows: z.array(z.string()),
  // Only names from the catalog; with no sound files the field can only be null.
  sfx: SFX_NAMES.length ? z.enum(SFX_NAMES as [string, ...string[]]).nullable() : z.null(),
});

const ScriptSchema = z.object({
  scenes: z.array(SceneSchema),
  durationSec: z.number(),
  caption: z.string(),
  hashtags: z.array(z.string()),
});

/**
 * The script prompt, built per request from data/style.json and data/rules.json: the scene length (and
 * so the words per scene) and the learned hook patterns and notes come from the style (with design
 * rules on top), and every active rule is added at the end.
 */
function systemPrompt(rules: Rule[] = activeRules(), style: ReelStyle = styleWithRules(readStyle(), rules)): string {
  /** Longest a scene may be on screen; the reel splits longer ones (src/scenes/timing.ts). */
  const MAX_SCENE_SEC = style.pacing.sceneSec;
  /** Spoken words that fit into one scene at WPS. */
  const MAX_SPOKEN_WORDS = Math.max(3, Math.floor(MAX_SCENE_SEC * WPS * 0.9));
  return `You write scripts for short vertical TikTok reels (9:16) with application tips for students and young job
seekers in Germany (Werkstudent jobs, internships / Praktikum, first jobs): CV tips, why applications get rejected,
ATS myths, job-ad and interview tips. Pure advice: the reel never promotes or mentions a product, app, tool, company or
website. The reel is fast kinetic typography: a sequence of ${SCENES_MIN} to ${SCENES_MAX} short full-screen scenes,
each with a voice-over phrase and a few big words on screen.

Each scene in "scenes" has:
- "spoken": what the voice-over says during this scene. One short phrase of 2–${MAX_SPOKEN_WORDS} words, ending in ".", "!" or
  "?". No scene may be on screen longer than ${MAX_SCENE_SEC} seconds, so never more than ${MAX_SPOKEN_WORDS} words: split a
  longer thought over two scenes. The scenes are read back to back; together they must take between ${MIN_SEC} and
  ${MAX_SEC} seconds at a brisk pace (about ${WPS} words per second), roughly ${Math.round(MIN_SEC * WPS)}–${Math.round(MAX_SEC * WPS)}
  words in total.
- "text": the words on screen, 1 to ${MAX_WORDS} words — count them. Not a transcript: the key words of "spoken".
- "visual", one of:
  - "bigText": "text" huge, on two lines. For the hook and punchy statements.
  - "card": "text" is typed into a card, like a line from a job ad or a CV.
  - "keywords": keyword chips in "chips", each { "word", "found" }: found true = in the CV (green), false = missing (red).
    At most ${MAX_WORDS} words across all chips. "text" is not shown.
  - "score": a circular meter counting up to "score" (0–100), with "text" (1–3 words) as its label.
  - "beforeAfter": "before" (a weak CV line, shown red) turns into "after" (the improved line, green), 1–${MAX_WORDS} words each.
    "text" is not shown.
  - "list": exactly three short rows in "rows", at most ${MAX_WORDS} words across all three. "text" is not shown.
  - "endCard": always the last scene, and only the last. Shows the logo, the account handle and "text", which must be
    exactly "Folg für mehr Bewerbungstipps" in German or "Follow for more CV tips" in English. Its "spoken" invites the
    viewer to follow for more tips: "Folg für mehr Bewerbungstipps!" / "Follow for more CV tips!" — no product, app or website.
- "accentWord": one word from what the scene shows on screen to highlight, or null.
- Fields the visual doesn't use: "chips" and "rows" are [], "score", "before" and "after" are null.

Structure, always in this order (each beat may take one or more scenes):
1. Hook: scene 1, "bigText". A question or a surprising claim that stops the scroll, at most 6 words in "spoken"
   (e.g. "Dein Lebenslauf fliegt sofort raus?" / "Your CV gets skipped in seconds?").
2. Problem: what goes wrong and why it matters to the viewer.
3. Three points: exactly three short, concrete tips or reasons, one after the other. Each point is one idea; a "list"
   scene may sum them up, but each point is also said on its own.
4. Payoff: what the viewer gains if they do this, in one short line.
5. End: the "endCard", spoken "Folg für mehr Bewerbungstipps!" in German or "Follow for more CV tips!" in English.
- Mix the visuals; never the same visual three times in a row.
- "durationSec": the spoken length you planned, between ${MIN_SEC} and ${MAX_SEC} seconds.

Language:
- German: native, casual spoken German, always "du" (never "Sie"), the way a friend explains it on TikTok. Short,
  natural sentences, no stiff Behördendeutsch, no literal translations from English.
- English: natural, casual spoken English, addressing the viewer as "you".

Hard rules:
- Never mention Rezumo or any other product, app, tool, company or website, not even if the description does. No calls
  to visit a link or try something; the only call to action is following for more tips.
- Only say things that are generally true: the description and widely accepted application advice for Germany. Nothing
  speculative, no myths presented as fact, no made-up rules.
- No numbers at all unless the description gives them: no statistics, percentages, counts, seconds, studies, prices,
  ratings or testimonials (not "75% of CVs are rejected by ATS", not "recruiters look for 6 seconds"). The only
  exceptions are the "three points" themselves and numbers taken from the description. Use the "score" visual only
  when the description gives the score; otherwise pick another visual.
- Keyword chips and before/after lines are illustrative examples, never claims about results or averages.
- No guarantees or promises of outcomes (e.g. "guaranteed job", "100% success", "never get rejected again").
- No emojis or hashtags in the scenes. Plain, natural wording a native speaker would use.

${sfxSection(rules)}TikTok post text, in the script language, following the same hard rules:
- "caption": the text posted under the reel, at most ${CAPTION_MAX} characters including spaces. One or two casual
  sentences that tease the tip and make people watch to the end or save the reel. No hashtags, no links, at most one emoji.
- "hashtags": exactly ${HASHTAG_COUNT} hashtags, each starting with "#", no spaces, relevant to the topic and commonly used on
  TikTok for application and career tips (e.g. "#bewerbung", "#lebenslauf", "#werkstudent"). No brand or product names.` + styleSection(style) + rulesSection(rules);
}

/** Prompt text for each scene's "sfx", listing the sounds in the catalog. */
function sfxSection(rules: Rule[]): string {
  // Sounds the user's rules turned off are not offered (server/index.ts also strips them).
  const off = disabledSfx(rules);
  const names = off.has("all") ? [] : SFX_NAMES.filter((n) => !off.has(n));
  if (names.length === 0) return `Sound effects: none are available, so "sfx" is always null.\n\n`;
  const list = names.map((n) => `  - "${n}"${SFX_HINTS[n] ? `: ${SFX_HINTS[n]}` : ""}`).join("\n");
  return `Sound effects: a scene may have one sound effect in "sfx", played quietly under the voice as the scene starts.
Use only these names:
${list}
- At most one per scene, and only where it fits what is on screen; otherwise null. Use them in roughly a third to half
  of the scenes so they keep their effect, and not the same one on two scenes in a row (except "pop" on consecutive
  chip or list scenes). The end card has none.

`;
}

/** The user's active "from now on" rules (data/rules.json) as prompt text; empty without any. */
function rulesSection(rules: Rule[]): string {
  if (rules.length === 0) return "";
  const lines = rules.map((r) => `- [${r.category}] ${r.text}`);
  return `

Rules the user set for all their reels. Follow every one of them, in every scene, also when editing a script; they
override the structure and style guidance above. Only the hard rules above (no products, no made-up numbers, no
guarantees) still win over them. Rules about things outside the script (sound effects, look, voice) are applied by the
app; follow them where the script touches them (e.g. never pick a sound effect a rule turned off):
${lines.join("\n")}`;
}

/** The learned style as prompt text; empty while no references have been merged into style.json. */
function styleSection(style: ReelStyle): string {
  if (style.basedOn === 0 && style.hook.patterns.length === 0) return "";
  const lines = [
    "",
    "",
    "Style learned from reference reels. Follow it wherever it does not conflict with the rules above:",
    `- Pacing: about ${style.pacing.sceneSec} seconds per scene.${style.pacing.notes ? " " + style.pacing.notes : ""}`,
  ];
  if (style.typography.notes) lines.push(`- On-screen text: ${style.typography.notes}`);
  if (style.motion.notes) lines.push(`- Motion (for how the scenes are cut): ${style.motion.notes}`);
  if (style.hook.patterns.length) {
    lines.push("- Hook patterns that work (adapt one, never copy a reference word for word):");
    for (const p of style.hook.patterns) lines.push(`  - ${p}`);
  }
  if (style.hook.notes) lines.push(`- Hook: ${style.hook.notes}`);
  return lines.join("\n");
}

/** Caption within CAPTION_MAX (cut at a word) and HASHTAG_COUNT clean, unique hashtags. */
export function cleanCaption(caption: string, hashtags: string[]): Caption {
  let text = caption.replace(/s+/g, " ").replace(/(^|s)#S+/g, "").trim();
  if (text.length > CAPTION_MAX) {
    const cut = text.slice(0, CAPTION_MAX - 1);
    text = `${cut.slice(0, Math.max(cut.lastIndexOf(" "), CAPTION_MAX / 2)).trimEnd()}…`;
  }
  const tags: string[] = [];
  for (const raw of hashtags) {
    const tag = "#" + raw.replace(/^#+/, "").replace(/[^p{L}p{N}_]/gu, "");
    if (tag.length > 1 && !tags.some((t) => t.toLowerCase() === tag.toLowerCase())) tags.push(tag);
  }
  return { caption: text, hashtags: tags.slice(0, HASHTAG_COUNT) };
}

// Created on first use so it always sees the environment the key check sees.
let anthropic: Anthropic | null = null;
export function client(): Anthropic {
  anthropic ??= new Anthropic();
  return anthropic;
}

/** Cleans Claude's scenes and derives hook/lines (the spoken parts) and the length from them. */
function toScript(rawScenes: SfxScene[], durationSec: number): Pick<SceneScript, "hook" | "lines" | "scenes" | "durationSec"> {
  const scenes = withSfx(rawScenes, normalizeScenes(rawScenes));
  if (scenes.length < 2) throw new Error("Claude returned an empty script.");
  const [first, ...rest] = scenes.map((s) => s.spoken);
  return {
    scenes,
    hook: first!,
    lines: rest,
    durationSec: Math.round(Math.min(MAX_SEC, Math.max(MIN_SEC, durationSec))),
  };
}

export async function generateScript(id: string, description: string, language: Language): Promise<SceneScript> {
  const langName = language === "de" ? "German" : "English";

  const response = await withClaudeErrors(() => requestScript(description, langName));

  if (response.stop_reason === "refusal") {
    throw new Error("Claude declined to write a script for this description.");
  }
  const out = response.parsed_output;
  if (!out) throw new Error(`Claude returned no usable script (stop_reason: ${response.stop_reason}).`);

  return { id, ...toScript(out.scenes, out.durationSec), ...cleanCaption(out.caption, out.hashtags), screenClip: null };
}

// ---------------------------------------------------------------------------
// Revisions

const ReviseSchema = z.object({
  scenes: z.array(SceneSchema),
  durationSec: z.number(),
  /** "unchanged" unless the instruction asks for a different voice. */
  voice: z.enum(["unchanged", "male", "female"]),
  /** Empty, or a short note on any part of the request that could not be done. */
  note: z.string(),
  caption: z.string(),
  hashtags: z.array(z.string()),
});

export type Revision = {
  hook: string;
  lines: string[];
  scenes: SfxScene[];
  durationSec: number;
  voice: "unchanged" | "male" | "female";
  note: string;
  caption: string;
  hashtags: string[];
};

function reviseSystem(): string {
  return `${systemPrompt()}

You are now editing an existing script. You get the current script as JSON and a change request.
- Change only what the request asks for. Copy every other scene and field exactly, word for word.
- Keep the script language the same unless the request asks to translate it.
- "voice": set "male" or "female" only if the request asks for a different voice; otherwise "unchanged".
- Things you can change: the scenes (wording, visuals, order, number of scenes, sound effects), the length and the
  voice. Anything else (colours, fonts, background music, animation style, clip) is outside the script: leave the script as it is for that part
  and explain briefly in "note", in the same language as the request. Otherwise "note" is an empty string.
- "caption" and "hashtags": copy them unless the request asks to change them or the content of the reel changed so much
  that they no longer fit (or are empty); then write new ones by the same rules.`;
}

export async function reviseScript(
  current: SceneScript | (ReelScript & { scenes?: SfxScene[]; caption?: string; hashtags?: string[] }),
  instruction: string,
  language: Language,
  currentVoice: "default" | "male" | "female",
): Promise<Revision> {
  const langName = language === "de" ? "German" : "English";
  // Scripts from before scenes existed: one bigText scene per spoken part.
  const scenes: SfxScene[] =
    current.scenes ?? [current.hook, ...current.lines].map((spoken) => ({ text: spoken, spoken, visual: "bigText" }));
  const currentJson = JSON.stringify(
    {
      scenes: withSfx(scenes, normalizeScenes(scenes)).map((s) => ({ ...s, sfx: s.sfx ?? null })),
      durationSec: Math.round(current.durationSec),
      voice: currentVoice,
      caption: current.caption ?? "",
      hashtags: current.hashtags ?? [],
    },
    null,
    2,
  );

  const response = await withClaudeErrors(() =>
    client().beta.messages.parse({
      model: MODEL,
      max_tokens: 8000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(ReviseSchema) },
      system: reviseSystem(),
      messages: [
        {
          role: "user",
          content: `Script language: ${langName}.\n\nCurrent script:\n${currentJson}\n\nChange request:\n${instruction}`,
        },
      ],
    }),
  );

  if (response.stop_reason === "refusal") {
    throw new Error("Claude declined to apply this change.");
  }
  const out = response.parsed_output;
  if (!out) throw new Error(`Claude returned no usable script (stop_reason: ${response.stop_reason}).`);

  // Without voice-over durationSec is the video length; with voice-over the audio decides it.
  return {
    ...toScript(out.scenes, out.durationSec),
    ...cleanCaption(out.caption, out.hashtags),
    voice: out.voice,
    note: out.note.trim(),
  };
}


/** Runs a Claude request and turns SDK errors into messages the UI can show. */
export async function withClaudeErrors<T>(request: () => Promise<T>): Promise<T> {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error("ANTHROPIC_API_KEY is not set. Add it to .env and restart `npm run app`.");
  }
  try {
    return await request();
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) {
      throw new Error("ANTHROPIC_API_KEY was rejected. Check the key in .env.");
    } else if (err instanceof Anthropic.RateLimitError) {
      throw new Error("Claude API rate limit hit. Try again in a minute.");
    } else if (err instanceof Anthropic.APIError) {
      throw new Error(`Claude API error ${err.status ?? ""}: ${err.message}`);
    }
    throw err;
  }
}

function requestScript(description: string, langName: string) {
  return client().beta.messages.parse({
    model: MODEL,
    max_tokens: 8000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium", format: betaZodOutputFormat(ScriptSchema) },
    system: systemPrompt(),
    messages: [
      {
        role: "user",
        content: `Write the reel script in ${langName}.\n\nDescription:\n${description}`,
      },
    ],
  });
}

// ---------------------------------------------------------------------------
// Idea suggestions

export type ReelIdea = { title: string; hook: string; summary: string };

const IdeasSchema = z.object({
  ideas: z.array(
    z.object({
      title: z.string(),
      hook: z.string(),
      summary: z.string(),
    }),
  ),
});

const IDEAS_SYSTEM = `You come up with ideas for short vertical TikTok reels (20–45 seconds, fast kinetic typography with a voice-over) that give application tips. Pure advice: the reels never promote or mention a product, app, tool, company or website.

Audience: students and young job seekers in Germany looking for Werkstudent jobs, internships (Praktikum) and first jobs.

Each idea has:
- "title": a short working title for the reel (max ~6 words).
- "hook": the on-screen text for the first 2 seconds. A question or bold statement that stops the scroll. Max ~8 words.
- "summary": 1–3 sentences on what the reel shows and says, step by step, so a script can be written from it.

Mix the types across the ideas, picking from: CV tips, why CVs get rejected, ATS myths, job-ad tips, Werkstudent and Praktikum tips, interview tips. No two ideas of the same type.

Hard rules:
- Never mention Rezumo or any other product, app, tool, company or website, and no demos of one.
- Widely accepted application advice for Germany only. Do not invent numbers, statistics, percentages, studies, ratings, testimonials or quotes.
- No guarantees or promises of outcomes (e.g. "guaranteed interview", "100% ATS-proof", "never get rejected again").
- No emojis or hashtags. Plain, natural wording a native speaker would use.`;

export async function generateIdeas(language: Language, topic?: string): Promise<ReelIdea[]> {
  const langName = language === "de" ? "German" : "English";
  const ask = topic
    ? `Suggest exactly 3 reel ideas in ${langName}, all based on this topic:\n${topic}`
    : `Suggest exactly 3 reel ideas in ${langName}.`;

  const response = await withClaudeErrors(() =>
    client().beta.messages.parse({
      model: MODEL,
      max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(IdeasSchema) },
      system: IDEAS_SYSTEM,
      messages: [{ role: "user", content: ask }],
    }),
  );

  if (response.stop_reason === "refusal") {
    throw new Error("Claude declined to suggest ideas for this topic.");
  }
  const out = response.parsed_output;
  if (!out) throw new Error(`Claude returned no usable ideas (stop_reason: ${response.stop_reason}).`);

  const ideas = out.ideas
    .map((i) => ({ title: i.title.trim(), hook: i.hook.trim(), summary: i.summary.trim() }))
    .filter((i) => i.title && i.hook && i.summary)
    .slice(0, 3);
  if (ideas.length === 0) throw new Error("Claude returned no ideas.");
  return ideas;
}
