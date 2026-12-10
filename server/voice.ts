// ElevenLabs voice-over with word timestamps derived from the character alignment.
import { writeFileSync } from "node:fs";
import type { Language } from "./script.ts";
import type { ReelScript } from "../src/types.ts";
import type { VoiceTrack, VoiceWord } from "../src/Reel.tsx";

const MODEL_ID = "eleven_multilingual_v2";
// Constant bitrate, so the duration follows from the file size.
const OUTPUT_FORMAT = "mp3_44100_128";
const BITRATE = 128_000;
// A bit livelier and faster than the defaults, for short-form reels.
const VOICE_SETTINGS = { stability: 0.4, similarity_boost: 0.8, style: 0.3, speed: 1.1 };

type Alignment = {
  characters: string[];
  character_start_times_seconds: number[];
  character_end_times_seconds: number[];
};

type TimestampResponse = {
  audio_base64: string;
  alignment: Alignment | null;
};

export function voiceEnabled(): boolean {
  return Boolean(process.env.ELEVENLABS_API_KEY);
}

/**
 * Speaks hook + lines, writes the MP3 to `mp3Path` and returns timing data.
 * `segments[0]` is the hook, `segments[i + 1]` is `lines[i]`.
 */
export async function synthesizeVoice(
  script: ReelScript,
  language: Language,
  mp3Path: string,
  /** Env var to read the voice ID from instead of the language default (e.g. ELEVENLABS_VOICE_DE_MALE). */
  voiceVarOverride?: string,
): Promise<Omit<VoiceTrack, "audioSrc">> {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) throw new Error("ELEVENLABS_API_KEY is not set.");
  const voiceVar = voiceVarOverride ?? (language === "de" ? "ELEVENLABS_VOICE_DE" : "ELEVENLABS_VOICE_EN");
  const voiceId = process.env[voiceVar]?.trim();
  if (!voiceId) throw new Error(`${voiceVar} is not set. Add a voice ID to .env.`);
  // Voice IDs aren't secret; logging the one actually sent makes .env mix-ups visible.
  console.log(`ElevenLabs TTS: voice ${voiceId} (from ${voiceVar}), model ${MODEL_ID}`);

  // Build the spoken text and remember where each part sits in it.
  // Parts without closing punctuation get a period so the voice pauses between them.
  const parts = [script.hook, ...script.lines];
  let text = "";
  const ranges: { from: number; to: number }[] = [];
  for (const part of parts) {
    if (text) text += " ";
    const from = text.length;
    text += part;
    ranges.push({ from, to: text.length });
    if (!/[.!?…:]$/.test(part)) text += ".";
  }

  const res = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}/with-timestamps?output_format=${OUTPUT_FORMAT}`,
    {
      method: "POST",
      headers: { "xi-api-key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ text, model_id: MODEL_ID, voice_settings: VOICE_SETTINGS }),
    },
  );
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.error(`ElevenLabs TTS failed for voice ${voiceId} (${voiceVar}): HTTP ${res.status} ${detail.slice(0, 300)}`);
    if (res.status === 401) throw new Error("ELEVENLABS_API_KEY was rejected. Check the key in .env.");
    if (res.status === 402) {
      throw new Error(
        `ElevenLabs refused voice ${voiceId} (${voiceVar}) for this plan: ${detail.slice(0, 200)} ` +
          `Free plans can only use voices in your own ElevenLabs "My Voices" list via the API; ` +
          `pick one there (or add a default voice to it) and put its ID in ${voiceVar}.`,
      );
    }
    throw new Error(`ElevenLabs error ${res.status} for voice ${voiceId}: ${detail.slice(0, 300)}`);
  }
  const data = (await res.json()) as TimestampResponse;
  const alignment = data.alignment;
  if (!data.audio_base64 || !alignment || alignment.characters.length === 0) {
    throw new Error("ElevenLabs returned no audio or no timing data.");
  }

  const audio = Buffer.from(data.audio_base64, "base64");
  writeFileSync(mp3Path, audio);

  const starts = alignment.character_start_times_seconds;
  const ends = alignment.character_end_times_seconds;
  const lastEnd = ends[ends.length - 1] ?? 0;
  const durationSec = Math.max(lastEnd, (audio.length * 8) / BITRATE);

  // The alignment has one entry per input character. If that ever doesn't hold,
  // fail loudly rather than showing captions out of sync.
  if (alignment.characters.length !== text.length) {
    throw new Error("ElevenLabs alignment does not match the input text; cannot time captions.");
  }

  const words: VoiceWord[] = [];
  const segments = ranges.map((range, segment) => {
    const segWords = wordsIn(text, range.from, range.to, starts, ends, segment);
    words.push(...segWords);
    return {
      start: segWords[0]?.start ?? starts[range.from] ?? 0,
      end: segWords[segWords.length - 1]?.end ?? ends[range.to - 1] ?? 0,
    };
  });

  return { durationSec, segments, words };
}

/** Splits text[from, to) on whitespace and times each word from its first and last character. */
function wordsIn(
  text: string,
  from: number,
  to: number,
  starts: number[],
  ends: number[],
  segment: number,
): VoiceWord[] {
  const words: VoiceWord[] = [];
  let i = from;
  while (i < to) {
    while (i < to && /\s/.test(text[i]!)) i++;
    if (i >= to) break;
    const wStart = i;
    while (i < to && !/\s/.test(text[i]!)) i++;
    words.push({
      word: text.slice(wStart, i),
      start: starts[wStart]!,
      end: ends[i - 1]!,
      segment,
    });
  }
  return words;
}
