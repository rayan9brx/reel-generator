// Turns a free-text description into a ReelScript via the Claude API.
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { ReelScript } from "../src/types.ts";
import { MAX_WORDS, SCENE_VISUALS, SCENES_MAX, SCENES_MIN, normalizeScenes, type Scene } from "../src/scenes/types.ts";

export type Language = "de" | "en";

/**
 * A script made of scenes. hook and lines carry each scene's spoken text (hook = scene 1), so the
 * voice-over speaks one timed part per scene and the rest of the app keeps working unchanged.
 */
export type SceneScript = ReelScript & { scenes: Scene[] };

const MODEL = "claude-sonnet-5-5";
const MIN_SEC = 20;
const MAX_SEC = 45;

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
});

const ScriptSchema = z.object({
  scenes: z.array(SceneSchema),
  durationSec: z.number(),
});

const SYSTEM = `You write scripts for short vertical TikTok reels (9:16) promoting rezumo.eu. The reel is fast kinetic
typography: a sequence of ${SCENES_MIN} to ${SCENES_MAX} short full-screen scenes, each with a voice-over phrase and a
few big words on screen.

Each scene in "scenes" has:
- "spoken": what the voice-over says during this scene. One short sentence or phrase of 3–10 words, ending in ".", "!" or "?".
  The scenes are read back to back; together they must take between ${MIN_SEC} and ${MAX_SEC} seconds at a natural pace
  (about 2.5 words per second), roughly ${Math.round(MIN_SEC * 2.5)}–${Math.round(MAX_SEC * 2.5)} words in total.
- "text": the words on screen, 1 to ${MAX_WORDS} words — count them. Not a transcript: the key words of "spoken".
- "visual", one of:
  - "bigText": "text" huge, on two lines. For the hook and punchy statements.
  - "card": "text" is typed into a white card, like a line from a job ad or a CV.
  - "keywords": keyword chips in "chips", each { "word", "found" }: found true = in the CV (green), false = missing (red).
    At most ${MAX_WORDS} words across all chips. "text" is not shown.
  - "score": a circular meter counting up to "score" (0–100), with "text" (1–3 words) as its label.
  - "beforeAfter": "before" (a weak CV line, shown red) turns into "after" (the improved line, green), 1–${MAX_WORDS} words each.
    "text" is not shown.
  - "list": exactly three short rows in "rows", at most ${MAX_WORDS} words across all three. "text" is not shown.
  - "endCard": always the last scene, and only the last. Shows the logo, "rezumo.eu" and "text", which must be
    "Kostenlos in der Beta" in German or "Free during the beta" in English.
- "accentWord": one word from what the scene shows on screen to highlight, or null.
- Fields the visual doesn't use: "chips" and "rows" are [], "score", "before" and "after" are null.

Structure:
- Scene 1 is the hook: "bigText", a question or bold statement that stops the scroll. Its "spoken" is at most 8 words.
- Then one idea per scene: each scene makes exactly one point. Mix the visuals; never the same visual three times in a row.
- The last scene is the "endCard".
- "durationSec": the spoken length you planned, between ${MIN_SEC} and ${MAX_SEC} seconds.

Hard rules:
- Use only facts given in the description. Do not invent numbers, statistics, percentages, user counts, prices, ratings or testimonials.
- Scores, keyword chips and before/after lines are examples of what the Rezumo app shows on screen, never claims about
  results (not "users raise their score by 40 points").
- No guarantees or promises of outcomes (e.g. "guaranteed job", "100% success", "never get rejected again").
- No emojis or hashtags. Plain, natural wording a native speaker would use.`;

// Created on first use so it always sees the environment the key check sees.
let anthropic: Anthropic | null = null;
function client(): Anthropic {
  anthropic ??= new Anthropic();
  return anthropic;
}

/** Cleans Claude's scenes and derives hook/lines (the spoken parts) and the length from them. */
function toScript(rawScenes: Scene[], durationSec: number): Pick<SceneScript, "hook" | "lines" | "scenes" | "durationSec"> {
  const scenes = normalizeScenes(rawScenes);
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

  return { id, ...toScript(out.scenes, out.durationSec), screenClip: null };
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
});

export type Revision = {
  hook: string;
  lines: string[];
  scenes: Scene[];
  durationSec: number;
  voice: "unchanged" | "male" | "female";
  note: string;
};

const REVISE_SYSTEM = `${SYSTEM}

You are now editing an existing script. You get the current script as JSON and a change request.
- Change only what the request asks for. Copy every other scene and field exactly, word for word.
- Keep the script language the same unless the request asks to translate it.
- "voice": set "male" or "female" only if the request asks for a different voice; otherwise "unchanged".
- Things you can change: the scenes (wording, visuals, order, number of scenes), the length and the voice. Anything else
  (colours, fonts, music, animation style, clip) is outside the script: leave the script as it is for that part
  and explain briefly in "note", in the same language as the request. Otherwise "note" is an empty string.`;

export async function reviseScript(
  current: ReelScript & { scenes?: Scene[] },
  instruction: string,
  language: Language,
  currentVoice: "default" | "male" | "female",
): Promise<Revision> {
  const langName = language === "de" ? "German" : "English";
  // Scripts from before scenes existed: one bigText scene per spoken part.
  const scenes: Scene[] =
    current.scenes ?? [current.hook, ...current.lines].map((spoken) => ({ text: spoken, spoken, visual: "bigText" }));
  const currentJson = JSON.stringify(
    { scenes: normalizeScenes(scenes), durationSec: Math.round(current.durationSec), voice: currentVoice },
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
      system: REVISE_SYSTEM,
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
  return { ...toScript(out.scenes, out.durationSec), voice: out.voice, note: out.note.trim() };
}


/** Runs a Claude request and turns SDK errors into messages the UI can show. */
async function withClaudeErrors<T>(request: () => Promise<T>): Promise<T> {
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
    system: SYSTEM,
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

const IDEAS_SYSTEM = `You come up with ideas for short vertical TikTok reels (20–45 seconds, text overlays on a screen recording or animated background) that promote Rezumo.

About Rezumo (rezumo.eu):
- A free CV tool, currently in beta.
- Shows a match / ATS score between a CV and a job ad.
- Lists keywords from the job ad that are missing in the CV.
- Rewrites the CV; the user accepts or rejects each suggested change individually.
- Exports an ATS-friendly PDF.

Audience: students and young job seekers in Germany looking for Werkstudent jobs, internships (Praktikum) and first jobs.

Each idea has:
- "title": a short working title for the reel (max ~6 words).
- "hook": the on-screen text for the first 2 seconds. A question or bold statement that stops the scroll. Max ~8 words.
- "summary": 1–3 sentences on what the reel shows and says, step by step, so a script can be written from it.

Mix the types across the ideas, picking from: CV tips, why CVs get rejected, ATS myths, an app demo of Rezumo, Werkstudent tips. No two ideas of the same type.

Hard rules:
- Only claim the Rezumo features listed above. Do not invent numbers, statistics, percentages, user counts, ratings, testimonials or quotes from users.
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
