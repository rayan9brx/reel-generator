// Turns errors from Claude, ElevenLabs and the renderer into one short sentence for the UI.

/** A readable message for the UI: no raw JSON, no stack traces. */
export function readableError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (/elevenlabs/i.test(raw)) return elevenLabs(raw);
  if (/^Claude API error/.test(raw)) return claude(raw);
  return firstLine(raw);
}

function elevenLabs(raw: string): string {
  const status = field(raw, "status");
  const message = field(raw, "message");
  const voiceVar = raw.match(/\((ELEVENLABS_VOICE_[A-Z_]+)\)/)?.[1];
  const http = Number(raw.match(/ElevenLabs error (\d{3})/)?.[1] ?? 0);
  const pickVoice = voiceVar ? ` Pick a voice from your own "My Voices" list in ElevenLabs and put its ID in ${voiceVar} in .env.` : "";

  if (status === "quota_exceeded") return "ElevenLabs: out of credits. Add credits or wait for the monthly reset.";
  if (status === "free_users_not_allowed" || status === "payment_required" || /refused voice .* for this plan/.test(raw)) {
    return `ElevenLabs: free plan can't use this voice.${pickVoice}`;
  }
  if (status === "voice_not_found" || http === 404) {
    return `ElevenLabs: voice not found. Check the voice ID${voiceVar ? ` in ${voiceVar}` : ""} in .env.`;
  }
  if (status === "invalid_api_key" || /API_KEY was rejected/.test(raw) || http === 401) {
    return "ElevenLabs: the API key was rejected. Check ELEVENLABS_API_KEY in .env.";
  }
  if (status === "detected_unusual_activity") {
    return "ElevenLabs: the free plan was blocked for unusual activity (a VPN can cause this). A paid plan lifts the block.";
  }
  if (status === "too_many_concurrent_requests" || status === "system_busy" || http === 429) {
    return "ElevenLabs: too busy right now. Try again in a minute.";
  }
  if (message) return `ElevenLabs: ${message}`;
  return firstLine(raw);
}

function claude(raw: string): string {
  const type = field(raw, "type", true);
  const message = field(raw, "message");
  if (type === "overloaded_error" || /\b529\b/.test(raw)) return "Claude is overloaded right now. Try again in a minute.";
  if (type === "rate_limit_error") return "Claude API rate limit hit. Try again in a minute.";
  if (message) return `Claude: ${message}`;
  return firstLine(raw);
}

/**
 * A string field from JSON inside a message, also when the JSON was cut off. With `last`, the
 * innermost (last) match, e.g. the error type rather than the outer "error" type.
 */
function field(raw: string, name: string, last = false): string | undefined {
  const re = new RegExp(`"${name}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)`, "g");
  const all = [...raw.matchAll(re)].map((m) => m[1]!);
  const value = last ? all[all.length - 1] : all[0];
  if (!value) return undefined;
  try {
    return JSON.parse(`"${value}"`) as string;
  } catch {
    return value;
  }
}

/** First line, without a trailing JSON body, at most 300 characters. */
function firstLine(raw: string): string {
  const line = (raw.split("\n").find((l) => l.trim()) ?? raw).trim();
  const noJson = line.replace(/\s*[{[].*$/, "").replace(/[:\s]+$/, "") || line;
  return noJson.length > 300 ? `${noJson.slice(0, 297)}…` : noJson;
}
