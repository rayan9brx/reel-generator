// Reference reels: uploaded MP4s that teach the generator a style. Each upload is sampled with
// ffmpeg (one frame every 2 s, tiled into one contact sheet), Claude describes its style, and
// "Update style" merges all descriptions into data/style.json.
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { RenderInternals } from "@remotion/renderer";
import { z } from "zod";
import { STYLE_LIMITS, TEXT_POSITIONS, TRANSITIONS, safeStyle, type ReelStyle } from "../src/scenes/style.ts";
import { decodePng, encodeBmp, tile, type Rgb } from "./contactSheet.ts";
import { readableError } from "./errors.ts";
import { MODEL, client, withClaudeErrors } from "./script.ts";
import { dataDir, readStyle, writeJsonAtomic } from "./styleFile.ts";

const exec = promisify(execFile);

/** Runs ffmpeg/ffprobe; a failure becomes one readable line instead of the whole command. */
async function run(file: string, args: string[]) {
  try {
    return await exec(file, args, { maxBuffer: 16 * 1024 * 1024 });
  } catch (err) {
    throw new Error(ffmpegMessage(err));
  }
}

function ffmpegMessage(err: unknown): string {
  const stderr = String((err as { stderr?: unknown }).stderr ?? "").trim().split("\n").pop()?.trim();
  return `ffmpeg could not read this video${stderr ? `: ${stderr}` : "."}`;
}

export const refDir = path.join(dataDir, "references");
const refFile = path.join(dataDir, "references.json");
mkdirSync(refDir, { recursive: true });

/** Seconds between sampled frames. */
const FRAME_EVERY_SEC = 2;
/** At most this many frames on one sheet (= the first 2 minutes); longer videos are sampled less often. */
const MAX_FRAMES = 60;
const FRAME_W = 180;
const FRAME_H = 320;

export type StyleAnalysis = {
  hook: string;
  pacingSecPerScene: number;
  textSize: string;
  textSizePx: number;
  textPosition: string;
  colors: string[];
  transitions: string;
  recurringElements: string[];
  summary: string;
};

export type Reference = {
  id: string;
  url: string;
  note: string;
  createdAt: string;
  durationSec: number | null;
  status: "analyzing" | "ready" | "error";
  error?: string;
  analysis?: StyleAnalysis;
};

// ---------------------------------------------------------------------------
// Storage

let references: Reference[] = load();

function load(): Reference[] {
  if (!existsSync(refFile)) return [];
  try {
    const list = JSON.parse(readFileSync(refFile, "utf8")) as Reference[];
    // An analysis that was running when the server stopped will not finish now.
    for (const r of list) {
      if (r.status === "analyzing") Object.assign(r, { status: "error", error: "Interrupted by a server restart. Click “Analyze again”." });
    }
    return list;
  } catch (err) {
    console.error("data/references.json is not valid JSON; starting with no references.", err);
    return [];
  }
}

const save = () => writeJsonAtomic(refFile, references);

export const videoPath = (id: string) => path.join(refDir, `${id}.mp4`);
export const thumbPath = (id: string) => path.join(refDir, `${id}.jpg`);
const sheetPath = (id: string) => path.join(refDir, `${id}-sheet.jpg`);

export function listReferences(): Reference[] {
  return [...references].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getReference(id: string): Reference | undefined {
  return references.find((r) => r.id === id);
}

/** Registers an uploaded video (already at videoPath(id)) and starts its analysis. */
export function addReference(id: string, url: string, note: string): Reference {
  const ref: Reference = { id, url, note, createdAt: new Date().toISOString(), durationSec: null, status: "analyzing" };
  references.push(ref);
  save();
  void analyze(ref);
  return ref;
}

export function reanalyze(ref: Reference) {
  if (ref.status === "analyzing") return;
  Object.assign(ref, { status: "analyzing", error: undefined });
  save();
  void analyze(ref);
}

export function deleteReference(id: string): boolean {
  const before = references.length;
  references = references.filter((r) => r.id !== id);
  for (const file of [videoPath(id), thumbPath(id), sheetPath(id)]) rmSync(file, { force: true });
  save();
  return references.length < before;
}

// ---------------------------------------------------------------------------
// ffmpeg (the copy that ships with Remotion, so nothing extra to install)

const bin = (type: "ffmpeg" | "ffprobe") =>
  RenderInternals.getExecutablePath({ type, indent: false, logLevel: "error", binariesDirectory: null });

async function probeDuration(file: string): Promise<number> {
  const { stdout } = await run(bin("ffprobe"), ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
  const sec = Number(stdout.trim());
  if (!Number.isFinite(sec) || sec <= 0) throw new Error("This file has no readable video length. Is it a valid MP4?");
  return sec;
}

/** One frame every FRAME_EVERY_SEC seconds, tiled left to right, top to bottom. Returns the frame count and interval. */
// Remotion's ffmpeg is a trimmed build without the fps/tile filters, so frames are grabbed one by one
// (fast seek before -i) as PNG and tiled in Node (see contactSheet.ts).
async function contactSheet(file: string, out: string, durationSec: number): Promise<{ frames: number; every: number }> {
  const every = Math.max(FRAME_EVERY_SEC, durationSec / MAX_FRAMES);
  const times: number[] = [];
  for (let t = 0; t < durationSec - 0.05 && times.length < MAX_FRAMES; t += every) times.push(t);

  const frames: Rgb[] = [];
  for (const t of times) {
    const args = ["-v", "error", "-ss", t.toFixed(2), "-i", file, "-frames:v", "1", "-vf", `scale=${FRAME_W}:${FRAME_H}`];
    args.push("-pix_fmt", "rgb24", "-c:v", "png", "-f", "image2pipe", "pipe:1");
    const { stdout } = await exec(bin("ffmpeg"), args, { encoding: "buffer", maxBuffer: 16 * 1024 * 1024 }).catch(
      (err: unknown) => {
        throw new Error(ffmpegMessage(err));
      },
    );
    if (stdout.length > 0) frames.push(decodePng(stdout));
  }
  if (frames.length === 0) throw new Error("ffmpeg could not read any frame from this video.");

  const cols = frames.length <= 12 ? 4 : frames.length <= 30 ? 6 : 8;
  const bmp = `${out}.bmp`;
  writeFileSync(bmp, encodeBmp(tile(frames, cols)));
  try {
    await run(bin("ffmpeg"), ["-v", "error", "-y", "-i", bmp, "-frames:v", "1", "-q:v", "4", out]);
  } finally {
    rmSync(bmp, { force: true });
  }
  return { frames: frames.length, every };
}

async function thumbnail(file: string, out: string, durationSec: number) {
  const at = Math.min(1, durationSec / 2);
  await run(bin("ffmpeg"), ["-v", "error", "-y", "-ss", at.toFixed(2), "-i", file, "-frames:v", "1", "-vf", "scale=270:-2", "-q:v", "4", out]);
}

// ---------------------------------------------------------------------------
// Claude: one analysis per reference

const AnalysisSchema = z.object({
  hook: z.string(),
  pacingSecPerScene: z.number(),
  textSize: z.enum(["small", "medium", "large", "huge"]),
  textSizePx: z.number(),
  textPosition: z.enum(["upper", "center", "lower", "mixed"]),
  colors: z.array(z.string()),
  transitions: z.string(),
  recurringElements: z.array(z.string()),
  summary: z.string(),
});

const ANALYZE_SYSTEM = `You analyse the visual style of short vertical (9:16) TikTok reels so a generator of kinetic-typography
reels can learn from them. You see a contact sheet: frames sampled at a fixed interval, in order from left to right and
top to bottom. Describe only what you can see; when the sampling is too coarse to be sure (e.g. cuts faster than the
interval), say it is an estimate. Write in English, short and concrete.

- "hook": what the first frames show to stop the scroll (the hook line if readable, and how it is presented).
- "pacingSecPerScene": estimated seconds per scene (how often the on-screen content changes), e.g. 1.5.
- "textSize" and "textSizePx": how big the main on-screen text is; textSizePx is the cap height scaled to a 1080 px wide frame.
- "textPosition": where the main text sits.
- "colors": the main colours as hex codes or plain names, at most 5.
- "transitions": how scenes change (hard cuts, slides, wipes, zooms, flashes …).
- "recurringElements": things that repeat across scenes (captions style, emojis, progress bars, logos, faces, b-roll …), at most 6.
- "summary": two sentences on the overall style.
Never copy long text from the reel; quote at most a short hook line.`;

async function analyze(ref: Reference) {
  try {
    const file = videoPath(ref.id);
    const durationSec = await probeDuration(file);
    ref.durationSec = Math.round(durationSec * 10) / 10;
    await thumbnail(file, thumbPath(ref.id), durationSec);
    const { frames, every } = await contactSheet(file, sheetPath(ref.id), durationSec);
    const image = readFileSync(sheetPath(ref.id)).toString("base64");

    const context = [
      `Video length: ${ref.durationSec} s. ${frames} frames, one every ${every.toFixed(1)} s, starting at 0 s.`,
      ref.note ? `Note from the user about this reference: ${ref.note}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const response = await withClaudeErrors(() =>
      client().beta.messages.parse({
        model: MODEL,
        max_tokens: 3000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "medium", format: betaZodOutputFormat(AnalysisSchema) },
        system: ANALYZE_SYSTEM,
        messages: [
          {
            role: "user",
            content: [
              { type: "image", source: { type: "base64", media_type: "image/jpeg", data: image } },
              { type: "text", text: context },
            ],
          },
        ],
      }),
    );
    if (response.stop_reason === "refusal") throw new Error("Claude declined to analyse this video.");
    const out = response.parsed_output;
    if (!out) throw new Error(`Claude returned no usable analysis (stop_reason: ${response.stop_reason}).`);

    ref.analysis = {
      ...out,
      pacingSecPerScene: Math.round(Math.min(30, Math.max(0.2, out.pacingSecPerScene)) * 10) / 10,
      textSizePx: Math.round(Math.min(400, Math.max(10, out.textSizePx))),
      colors: out.colors.slice(0, 5),
      recurringElements: out.recurringElements.slice(0, 6),
    };
    ref.status = "ready";
    ref.error = undefined;
  } catch (err) {
    ref.status = "error";
    ref.error = readableError(err);
    console.error(`Reference ${ref.id}: analysis failed:`, err);
  }
  save();
}

// ---------------------------------------------------------------------------
// Claude: merge all analyses into one style

const StyleSchema = z.object({
  pacing: z.object({ sceneSec: z.number(), notes: z.string() }),
  typography: z.object({
    fontSizePx: z.number(),
    position: z.enum(TEXT_POSITIONS),
    uppercase: z.boolean(),
    notes: z.string(),
  }),
  motion: z.object({ transition: z.enum(TRANSITIONS), notes: z.string() }),
  hook: z.object({ patterns: z.array(z.string()), notes: z.string() }),
});

const MERGE_SYSTEM = `You maintain the style rules of a generator for kinetic-typography TikTok reels (9:16, 1080×1920,
big words on a dark background, one short voice-over phrase per scene). You get the current rules and style analyses of
reference reels. Merge what the references have in common into new rules. Where they disagree, follow the majority;
keep a current rule when the references say nothing about it.

Rules you write, and what the generator can actually do with them:
- "pacing.sceneSec": target seconds per scene, between ${STYLE_LIMITS.sceneSec.min} and ${STYLE_LIMITS.sceneSec.max}. "notes": one sentence on rhythm.
- "typography.fontSizePx": size of the big on-screen words in px, between ${STYLE_LIMITS.fontSizePx.min} and ${STYLE_LIMITS.fontSizePx.max}.
  "position": upper, center or lower third. "uppercase": whether the words are in capitals. "notes": one sentence.
- "motion.transition": "cut" (hard cuts), "slide" (each scene slides up), "wipe" (colour wipes), or "mixed" (alternating
  wipes and slides). "notes": one sentence.
- "hook.patterns": 2–5 reusable hook patterns as templates, e.g. "Question that challenges a belief: 'Do you really …?'".
  No text copied from the references beyond a few words. "notes": one sentence.
Keep the brand fixed: no rules about colours, logos, faces or products.`;

export async function proposeStyle(): Promise<{ current: ReelStyle; proposed: ReelStyle }> {
  const ready = references.filter((r) => r.status === "ready" && r.analysis);
  if (ready.length === 0) throw new Error("No analysed references yet. Add a reference and wait for its analysis.");
  const current = readStyle();
  const input = JSON.stringify(
    {
      currentRules: { pacing: current.pacing, typography: current.typography, motion: current.motion, hook: current.hook },
      references: ready.map((r) => ({ note: r.note || undefined, durationSec: r.durationSec, analysis: r.analysis })),
    },
    null,
    2,
  );

  const response = await withClaudeErrors(() =>
    client().beta.messages.parse({
      model: MODEL,
      max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(StyleSchema) },
      system: MERGE_SYSTEM,
      messages: [{ role: "user", content: input }],
    }),
  );
  if (response.stop_reason === "refusal") throw new Error("Claude declined to merge the references.");
  const out = response.parsed_output;
  if (!out) throw new Error(`Claude returned no usable style (stop_reason: ${response.stop_reason}).`);

  const proposed = safeStyle({ ...out, basedOn: ready.length, updatedAt: new Date().toISOString() });
  return { current, proposed };
}
