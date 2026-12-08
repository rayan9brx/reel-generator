// Turns a free-text description into a ReelScript via the Claude API.
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { ReelScript } from "../src/types.ts";

export type Language = "de" | "en";

const MODEL = "claude-sonnet-5-5";
const MIN_SEC = 20;
const MAX_SEC = 45;

const ScriptSchema = z.object({
  hook: z.string(),
  lines: z.array(z.string()),
  durationSec: z.number(),
});

const SYSTEM = `You write scripts for short vertical TikTok reels (9:16) promoting rezumo.eu.

The reel has this fixed structure:
- "hook": shown big for the first 2 seconds. A question or bold statement that stops the scroll. Max ~8 words.
- "lines": 3 to 7 short text overlays shown one after another. Each max ~10 words, readable in a few seconds. Together they explain the idea step by step.
- After the lines, the reel always ends with "Link in Bio · rezumo.eu" (added automatically; do not include it).
- "durationSec": total length between ${MIN_SEC} and ${MAX_SEC} seconds. Plan roughly 4–6 seconds per line plus 4 seconds for hook and outro.

Hard rules:
- Use only facts given in the description. Do not invent numbers, statistics, percentages, user counts, prices, ratings or testimonials.
- No guarantees or promises of outcomes (e.g. "guaranteed job", "100% success", "never get rejected again").
- No emojis or hashtags. Plain, natural wording a native speaker would use.`;

// Created on first use so it always sees the environment the key check sees.
let anthropic: Anthropic | null = null;
function client(): Anthropic {
  anthropic ??= new Anthropic();
  return anthropic;
}

export async function generateScript(
  id: string,
  description: string,
  language: Language,
): Promise<ReelScript> {
  const langName = language === "de" ? "German" : "English";

  const response = await withClaudeErrors(() => requestScript(description, langName));

  if (response.stop_reason === "refusal") {
    throw new Error("Claude declined to write a script for this description.");
  }
  const out = response.parsed_output;
  if (!out) throw new Error(`Claude returned no usable script (stop_reason: ${response.stop_reason}).`);

  const hook = out.hook.trim();
  const lines = out.lines.map((l) => l.trim()).filter(Boolean).slice(0, 7);
  if (!hook || lines.length === 0) throw new Error("Claude returned an empty script.");

  const durationSec = Math.round(Math.min(MAX_SEC, Math.max(MIN_SEC, out.durationSec)));
  return { id, hook, lines, durationSec, screenClip: null };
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
    max_tokens: 4000,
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
