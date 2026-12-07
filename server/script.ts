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

const client = new Anthropic();

export async function generateScript(
  id: string,
  description: string,
  language: Language,
): Promise<ReelScript> {
  const langName = language === "de" ? "German" : "English";

  const response = await callClaude(description, langName);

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

async function callClaude(description: string, langName: string) {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error("ANTHROPIC_API_KEY is not set. Add it to .env and restart `npm run app`.");
  }
  try {
    return await requestScript(description, langName);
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
  return client.beta.messages.parse({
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
