// Turns a free-text "from now on…" instruction into short single rules via Claude and saves them.
import { randomBytes } from "node:crypto";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { STYLE_LIMITS, TEXT_POSITIONS, TRANSITIONS } from "../src/scenes/style.ts";
import { client, MODEL, SFX_NAMES, withClaudeErrors } from "./script.ts";
import { cleanEffects, MAX_RULE_TEXT, MAX_RULES, RULE_CATEGORIES, readRules, writeRules, type Rule } from "./rulesFile.ts";

export const MAX_INSTRUCTION = 2000;

function rulesSchema() {
  const sfx = z.enum(["all", ...SFX_NAMES] as [string, ...string[]]);
  return z.object({
    rules: z.array(
      z.object({
        text: z.string(),
        category: z.enum(RULE_CATEGORIES),
        disabledSfx: z.array(sfx),
        voice: z.enum(["none", "male", "female"]),
        style: z.object({
          fontSizePx: z.number().nullable(),
          position: z.enum(TEXT_POSITIONS).nullable(),
          uppercase: z.boolean().nullable(),
          transition: z.enum(TRANSITIONS).nullable(),
          sceneSec: z.number().nullable(),
        }),
      }),
    ),
  });
}

function system(): string {
  return `You turn a user's standing instruction for a TikTok reel generator into short, single rules that apply to
every future reel. The reels are fast kinetic-typography videos with a voice-over, built from scenes (big text, typed
cards, keyword chips, score meters, before/after lines, lists, an end card), with optional sound effects.

Split the instruction into separate rules, one idea each. Each "text" is one short imperative sentence in the language
of the instruction (e.g. "Keine Emojis." / "The hook is always a question."). Drop filler like "from now on". Do not
invent rules the instruction doesn't contain. If the instruction is a one-off change for a single reel that makes no
sense as a lasting rule, still phrase it as a general rule if possible; return no rules only if nothing in it can apply
to future reels.

"category":
- "script": wording, structure, hook, tone, language, length, captions, hashtags.
- "voice": the voice-over (male/female voice, speed, how it speaks).
- "sound": sound effects.
- "design": look of the video: text size, position, uppercase, transitions, scene pace, colours, fonts.
- "objects": what is shown on screen: which scene visuals (cards, chips, score, lists, before/after), logo, end card.

Effects, so the app can apply the rule directly (leave them empty/null/"none" when the rule doesn't set them):
- "disabledSfx": sound effects the rule turns off. Available: ${SFX_NAMES.length ? SFX_NAMES.join(", ") : "none"}.
  Use "all" when the rule turns off all sound effects. Empty for any other rule.
- "voice": "male" or "female" only if the rule asks for that voice; otherwise "none".
- "style": only for design rules that set one of these: "fontSizePx" (big-text size, ${STYLE_LIMITS.fontSizePx.min}–${STYLE_LIMITS.fontSizePx.max};
  "bigger text" is about 84, "smaller text" about 56), "position" (${TEXT_POSITIONS.join(", ")}), "uppercase" (true/false),
  "transition" (${TRANSITIONS.join(", ")}), "sceneSec" (seconds per scene, ${STYLE_LIMITS.sceneSec.min}–${STYLE_LIMITS.sceneSec.max}; "faster" about 1.5).
  Every other field null.`;
}

/** Splits the instruction with Claude, saves the new rules (active) and returns them. */
export async function addRules(instruction: string): Promise<Rule[]> {
  const response = await withClaudeErrors(() =>
    client().beta.messages.parse({
      model: MODEL,
      max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(rulesSchema()) },
      system: system(),
      messages: [{ role: "user", content: `Instruction:\n${instruction}` }],
    }),
  );
  if (response.stop_reason === "refusal") throw new Error("Claude declined to turn this into rules.");
  const out = response.parsed_output;
  if (!out) throw new Error(`Claude returned no usable rules (stop_reason: ${response.stop_reason}).`);

  const now = new Date().toISOString();
  const created: Rule[] = out.rules
    .map((r) => ({ ...r, text: r.text.trim().slice(0, MAX_RULE_TEXT) }))
    .filter((r) => r.text)
    .map((r) => {
      const style = Object.fromEntries(Object.entries(r.style).filter(([, v]) => v !== null));
      const effects = cleanEffects({
        disabledSfx: r.disabledSfx,
        voice: r.voice === "none" ? undefined : r.voice,
        style,
      });
      return {
        id: randomBytes(4).toString("hex"),
        text: r.text,
        category: r.category,
        active: true,
        createdAt: now,
        ...(effects && { effects }),
      };
    });
  if (created.length === 0) throw new Error("Nothing in this instruction works as a rule for future reels.");

  const existing = readRules();
  if (existing.length + created.length > MAX_RULES) {
    throw new Error(`Too many rules (max ${MAX_RULES}). Delete some first.`);
  }
  writeRules([...existing, ...created]);
  return created;
}
