import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import express from "express";
import multer from "multer";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { generateIdeas, generateScript, reviseScript, type Language } from "./script.ts";
import { synthesizeVoice, voiceEnabled } from "./voice.ts";
import type { ReelScript } from "../src/types.ts";
import type { ReelProps, VoiceTrack } from "../src/Reel.tsx";

/** Seconds of "Link in Bio" end card after the voice-over finishes. */
const END_CARD_SEC = 1.5;

const root = path.resolve(import.meta.dirname, "..");
const outDir = path.join(root, "out");
const uploadDir = path.join(root, "uploads");
mkdirSync(outDir, { recursive: true });
mkdirSync(uploadDir, { recursive: true });

const PORT = Number(process.env.PORT ?? 3001);
const HOST = "127.0.0.1";
const MAX_DESCRIPTION = 3000;

type JobStatus = "queued" | "scripting" | "rendering" | "done" | "error";
type VoiceChoice = "default" | "male" | "female";

/** One render of a reel. Version 1 comes from /api/generate, later versions from /revise. */
type Job = {
  id: string;
  reelId: string;
  version: number;
  status: JobStatus;
  progress: number; // 0..1, render progress
  error?: string;
  script?: ReelScript;
  videoUrl?: string;
  /** The change request that produced this version (absent for v1). */
  instruction?: string;
  /** Claude's note when part of the request couldn't be applied. */
  note?: string;
  voiceChoice: VoiceChoice;
};
type Reel = { id: string; language: Language; versions: Job[] };

const jobs = new Map<string, Job>();
const reels = new Map<string, Reel>();

// Bundle the Remotion project once at startup; every render reuses it.
console.log("Bundling Remotion project…");
const serveUrlPromise = bundle({ entryPoint: path.join(root, "src/index.ts") });
serveUrlPromise.then(
  () => console.log("Bundle ready."),
  (err) => console.error("Bundling failed:", err),
);

// Renders are CPU-heavy: run them one at a time.
let renderQueue: Promise<unknown> = Promise.resolve();

/** Env var holding the ElevenLabs voice for this language + choice (undefined = the default var). */
function voiceVarFor(language: Language, choice: VoiceChoice): string | undefined {
  if (choice === "default") return undefined;
  return `ELEVENLABS_VOICE_${language.toUpperCase()}_${choice.toUpperCase()}`;
}

/** Script step (generate or revise), then voice-over and render. Output files are named after job.id. */
async function runJob(job: Job, language: Language, makeScript: () => Promise<ReelScript>) {
  try {
    job.status = "scripting";
    const script = await makeScript();

    // Voice-over is optional: without an ElevenLabs key we render the silent version.
    // (The UI keeps showing "scripting" during this step; it has no separate status for it.)
    let voice: VoiceTrack | null = null;
    if (voiceEnabled()) {
      const voiceVar = voiceVarFor(language, job.voiceChoice);
      if (voiceVar && !process.env[voiceVar]?.trim()) {
        throw new Error(`No ${job.voiceChoice} voice configured. Set ${voiceVar} in .env and restart.`);
      }
      const track = await synthesizeVoice(script, language, path.join(outDir, `${job.id}.mp3`), voiceVar);
      voice = { ...track, audioSrc: `http://${HOST}:${PORT}/out/${job.id}.mp3` };
      script.durationSec = track.durationSec + END_CARD_SEC;
    }

    job.script = script;
    const props: ReelProps = { ...script, voice };
    writeFileSync(path.join(outDir, `${job.id}.json`), JSON.stringify(props, null, 2));

    job.status = "queued";
    const run = renderQueue.then(async () => {
      job.status = "rendering";
      const serveUrl = await serveUrlPromise;
      const inputProps = props as unknown as Record<string, unknown>;
      const composition = await selectComposition({ serveUrl, id: "Reel", inputProps });
      await renderMedia({
        composition,
        serveUrl,
        codec: "h264",
        outputLocation: path.join(outDir, `${job.id}.mp4`),
        inputProps,
        onProgress: ({ progress }) => {
          job.progress = progress;
        },
      });
    });
    renderQueue = run.catch(() => {});
    await run;

    job.progress = 1;
    job.videoUrl = `/out/${job.id}.mp4`;
    job.status = "done";
  } catch (err) {
    job.status = "error";
    job.error = err instanceof Error ? err.message : String(err);
    console.error(`Job ${job.id} failed:`, err);
  }
}

const inProgress = (j: Job) => j.status !== "done" && j.status !== "error";

const upload = multer({
  storage: multer.diskStorage({
    destination: uploadDir,
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, "") || ".mp4";
      cb(null, `${randomBytes(6).toString("hex")}${ext}`);
    },
  }),
  limits: { fileSize: 500 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, file.mimetype.startsWith("video/")),
});

const app = express();
app.use("/out", express.static(outDir));
app.use("/uploads", express.static(uploadDir));

app.post("/api/generate", upload.single("clip"), (req, res) => {
  const description = String(req.body?.description ?? "").trim();
  const language: Language = req.body?.language === "en" ? "en" : "de";
  if (!description) {
    res.status(400).json({ error: "Description is required." });
    return;
  }
  if (description.length > MAX_DESCRIPTION) {
    res.status(400).json({ error: `Description is too long (max ${MAX_DESCRIPTION} characters).` });
    return;
  }

  const id = randomBytes(4).toString("hex");
  const job: Job = { id, reelId: id, version: 1, status: "queued", progress: 0, voiceChoice: "default" };
  jobs.set(id, job);
  reels.set(id, { id, language, versions: [job] });

  const clipFile = req.file?.filename;
  void runJob(job, language, async () => {
    const script = await generateScript(id, description, language);
    if (clipFile) script.screenClip = `http://${HOST}:${PORT}/uploads/${clipFile}`;
    return script;
  });
  res.status(202).json({ id });
});

app.post("/api/ideas", express.json({ limit: "20kb" }), async (req, res) => {
  const language: Language = req.body?.lang === "en" ? "en" : "de";
  const topic = typeof req.body?.topic === "string" ? req.body.topic.trim() : "";
  if (topic.length > MAX_DESCRIPTION) {
    res.status(400).json({ error: `Topic is too long (max ${MAX_DESCRIPTION} characters).` });
    return;
  }
  try {
    res.json(await generateIdeas(language, topic || undefined));
  } catch (err) {
    console.error("Ideas failed:", err);
    res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.get("/api/jobs/:id", (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) {
    res.status(404).json({ error: "Job not found." });
    return;
  }
  res.json(job);
});

app.get("/api/reels/:id", (req, res) => {
  const reel = reels.get(req.params.id);
  if (!reel) {
    res.status(404).json({ error: "Reel not found. Reels are kept in memory, so a server restart forgets them." });
    return;
  }
  res.json(reel);
});

app.post("/api/reels/:id/revise", express.json({ limit: "20kb" }), (req, res) => {
  const reel = reels.get(req.params.id);
  if (!reel) {
    res.status(404).json({ error: "Reel not found. Reels are kept in memory, so a server restart forgets them." });
    return;
  }
  const instruction = typeof req.body?.instruction === "string" ? req.body.instruction.trim() : "";
  if (!instruction) {
    res.status(400).json({ error: "Describe what to change." });
    return;
  }
  if (instruction.length > MAX_DESCRIPTION) {
    res.status(400).json({ error: `Instruction is too long (max ${MAX_DESCRIPTION} characters).` });
    return;
  }
  if (reel.versions.some(inProgress)) {
    res.status(409).json({ error: "A version of this reel is still being made. Wait for it to finish." });
    return;
  }

  // Revise the version the user is looking at, or the latest finished one.
  const fromVersion = Number(req.body?.fromVersion);
  const done = reel.versions.filter((v) => v.status === "done" && v.script);
  const base = done.find((v) => v.version === fromVersion) ?? done[done.length - 1];
  if (!base?.script) {
    res.status(409).json({ error: "There is no finished version to change yet." });
    return;
  }
  const baseScript = base.script;

  const version = reel.versions.length + 1;
  const job: Job = {
    id: `${reel.id}-v${version}`,
    reelId: reel.id,
    version,
    status: "queued",
    progress: 0,
    instruction,
    voiceChoice: base.voiceChoice,
  };
  jobs.set(job.id, job);
  reel.versions.push(job);

  void runJob(job, reel.language, async () => {
    const revised = await reviseScript(baseScript, instruction, reel.language, base.voiceChoice);
    if (revised.voice !== "unchanged") job.voiceChoice = revised.voice;
    if (revised.note) job.note = revised.note;
    return {
      ...baseScript,
      id: job.id,
      hook: revised.hook,
      lines: revised.lines,
      scenes: revised.scenes,
      durationSec: revised.durationSec,
    };
  });
  res.status(202).json({ version, jobId: job.id });
});

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  res.status(400).json({ error: err instanceof Error ? err.message : "Bad request." });
});

// Report which keys are configured (presence only, never values).
console.log(`ANTHROPIC_API_KEY set: ${Boolean(process.env.ANTHROPIC_API_KEY)}`);
console.log(`ELEVENLABS_API_KEY set: ${Boolean(process.env.ELEVENLABS_API_KEY)}`);

const server = app.listen(PORT, HOST, (error?: Error) => {
  if (error) return; // Express 5 also calls this on failure; the "error" handler below reports it.
  console.log(`API on http://${HOST}:${PORT}`);
  console.log(voiceEnabled() ? "Voice-over: ElevenLabs" : "Voice-over: off (ELEVENLABS_API_KEY not set)");
});
server.on("error", (err: NodeJS.ErrnoException) => {
  if (err.code === "EADDRINUSE") {
    // An older server still holds the port and would keep answering with stale code and env.
    console.error(
      `Port ${PORT} is already in use, probably by an older "npm run app" that is still running. ` +
        `Stop it (close its terminal or end the node process) and start again.`,
    );
  } else {
    console.error("Server failed to start:", err);
  }
  process.exit(1);
});
