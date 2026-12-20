import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import express from "express";
import multer from "multer";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { readableError } from "./errors.ts";
import {
  addReference,
  deleteReference,
  getReference,
  listReferences,
  proposeStyle,
  reanalyze,
  refDir,
  thumbPath,
  videoPath,
} from "./references.ts";
import { hasStyleFile, readStyle, writeStyle } from "./styleFile.ts";
import { safeStyle } from "../src/scenes/style.ts";
import {
  cleanSfx,
  generateIdeas,
  generateScript,
  reviseScript,
  withSfx,
  type Language,
  type SceneScript,
  type SfxScene,
} from "./script.ts";
import { synthesizeVoice, voiceEnabled } from "./voice.ts";
import { addRules, MAX_INSTRUCTION } from "./rules.ts";
import { activeRules, disabledSfx, readRules, ruleVoice, styleWithRules, writeRules } from "./rulesFile.ts";
import { normalizeScenes, SCENE_VISUALS, type Scene } from "../src/scenes/types.ts";
import type { ReelProps, VoiceTrack } from "../src/Reel.tsx";

/** Seconds of end card after the voice-over finishes. */
const END_CARD_SEC = 1.5;

const root = path.resolve(import.meta.dirname, "..");
const outDir = path.join(root, "out");
const uploadDir = path.join(root, "uploads");
const historyFile = path.join(outDir, "reels.json");
mkdirSync(outDir, { recursive: true });
mkdirSync(uploadDir, { recursive: true });

const PORT = Number(process.env.PORT ?? 3001);
const HOST = "127.0.0.1";
const MAX_DESCRIPTION = 3000;

/**
 * Steps of one version: Script → Voice → Preview (status "ready": the browser plays it with the
 * Remotion Player). The MP4 is rendered separately, only when asked for (see Job.render).
 */
type JobStatus = "queued" | "scripting" | "voicing" | "ready" | "error";
type VoiceChoice = "default" | "male" | "female";
type RenderState = {
  status: "idle" | "queued" | "rendering" | "done" | "error";
  progress: number; // 0..1
  error?: string;
  videoUrl?: string;
};

/** One version of a reel. Version 1 comes from /api/generate, later ones from /revise or /scenes. */
type Job = {
  id: string;
  reelId: string;
  version: number;
  createdAt: string;
  status: JobStatus;
  error?: string;
  script?: SceneScript;
  /** What the Player and the renderer play. Audio paths are relative (/out/…); kept out of reels.json. */
  props?: ReelProps;
  render: RenderState;
  /** The change request that produced this version (absent for v1). */
  instruction?: string;
  /** Claude's note when part of the request couldn't be applied. */
  note?: string;
  voiceChoice: VoiceChoice;
};
type Reel = { id: string; language: Language; createdAt: string; versions: Job[] };

const jobs = new Map<string, Job>();
const reels = new Map<string, Reel>();

// ---------------------------------------------------------------------------
// History: every reel and version is kept in out/reels.json, so the history and the result pages
// survive a restart. Player props live in out/<job>.json next to the audio.

function saveHistory() {
  const data = [...reels.values()].map((r) => ({ ...r, versions: r.versions.map(({ props: _props, ...v }) => v) }));
  const tmp = `${historyFile}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2));
  renameSync(tmp, historyFile);
}

function loadHistory() {
  if (!existsSync(historyFile)) return;
  let data: Reel[];
  try {
    data = JSON.parse(readFileSync(historyFile, "utf8")) as Reel[];
  } catch (err) {
    console.error(`Could not read ${historyFile}; starting with an empty history.`, err);
    return;
  }
  for (const reel of data) {
    for (const job of reel.versions) {
      // Whatever was running when the server stopped will not finish now.
      if (job.status !== "ready" && job.status !== "error") {
        job.status = "error";
        job.error = "Interrupted by a server restart.";
      }
      if (job.render.status === "queued" || job.render.status === "rendering") job.render = { status: "idle", progress: 0 };
      if (job.render.status === "done" && !existsSync(path.join(outDir, `${job.id}.mp4`))) job.render = { status: "idle", progress: 0 };
      if (job.status === "ready") {
        try {
          job.props = JSON.parse(readFileSync(path.join(outDir, `${job.id}.json`), "utf8")) as ReelProps;
        } catch {
          job.status = "error";
          job.error = "The preview data of this version is missing from out/.";
        }
      }
      jobs.set(job.id, job);
    }
    reels.set(reel.id, reel);
  }
  console.log(`History: ${reels.size} reel(s) loaded from out/reels.json.`);
}
loadHistory();

// ---------------------------------------------------------------------------
// Making a version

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

function newJob(reel: Reel, fields: Partial<Job> = {}): Job {
  const version = reel.versions.length + 1;
  const job: Job = {
    id: version === 1 ? reel.id : `${reel.id}-v${version}`,
    reelId: reel.id,
    version,
    createdAt: new Date().toISOString(),
    status: "queued",
    render: { status: "idle", progress: 0 },
    voiceChoice: "default",
    ...fields,
  };
  jobs.set(job.id, job);
  reel.versions.push(job);
  return job;
}

/**
 * Script step, then the voice-over, then the preview is ready. `reuseVoice` skips the voice step
 * when the spoken text did not change (scene edits that only touch on-screen words).
 */
async function runJob(job: Job, language: Language, makeScript: () => Promise<SceneScript>, reuseVoice?: VoiceTrack | null) {
  try {
    job.status = "scripting";
    saveHistory();
    const rules = activeRules();
    const script = withoutDisabledSfx(await makeScript(), disabledSfx(rules));
    job.script = script;

    // Voice-over is optional: without an ElevenLabs key the reel stays silent.
    let voice: VoiceTrack | null = null;
    if (reuseVoice) {
      voice = reuseVoice;
      script.durationSec = reuseVoice.durationSec + END_CARD_SEC;
    } else if (voiceEnabled()) {
      job.status = "voicing";
      saveHistory();
      const voiceVar = voiceVarFor(language, job.voiceChoice);
      if (voiceVar && !process.env[voiceVar]?.trim()) {
        throw new Error(`No ${job.voiceChoice} voice configured. Set ${voiceVar} in .env and restart.`);
      }
      const track = await synthesizeVoice(script, language, path.join(outDir, `${job.id}.mp3`), voiceVar);
      voice = { ...track, audioSrc: `/out/${job.id}.mp3` };
      script.durationSec = track.durationSec + END_CARD_SEC;
    }

    // The style (with the design rules on top) is frozen into each version, so older versions keep
    // looking the way they did.
    const props: ReelProps = { ...script, voice, style: styleWithRules(readStyle(), rules) };
    writeFileSync(path.join(outDir, `${job.id}.json`), JSON.stringify(props, null, 2));
    job.props = props;
    job.status = "ready";
  } catch (err) {
    job.status = "error";
    job.error = readableError(err);
    console.error(`Job ${job.id} failed:`, err);
  }
  saveHistory();
}

/** Drops the sound effects that active rules turned off ("all" = every one). */
function withoutDisabledSfx(script: SceneScript, off: Set<string>): SceneScript {
  if (off.size === 0) return script;
  const scenes = script.scenes.map((s) => (s.sfx && (off.has("all") || off.has(s.sfx)) ? { ...s, sfx: null } : s));
  return { ...script, scenes };
}

/** The renderer's Chrome fetches audio from this server, so relative paths become full URLs. */
function forRenderer(props: ReelProps): ReelProps {
  const abs = (src: string) => (src.startsWith("/") ? `http://${HOST}:${PORT}${src}` : src);
  return {
    ...props,
    screenClip: props.screenClip ? abs(props.screenClip) : props.screenClip,
    voice: props.voice ? { ...props.voice, audioSrc: abs(props.voice.audioSrc) } : null,
  };
}

/** Queues the MP4 render of a finished version (once; later calls return the same render). */
function startRender(job: Job) {
  const busy = job.render.status === "queued" || job.render.status === "rendering";
  if (busy || job.render.status === "done" || !job.props) return;
  job.render = { status: "queued", progress: 0 };
  saveHistory();

  const inputProps = forRenderer(job.props) as unknown as Record<string, unknown>;
  const run = renderQueue.then(async () => {
    job.render.status = "rendering";
    const serveUrl = await serveUrlPromise;
    const composition = await selectComposition({ serveUrl, id: "Reel", inputProps });
    await renderMedia({
      composition,
      serveUrl,
      codec: "h264",
      outputLocation: path.join(outDir, `${job.id}.mp4`),
      inputProps,
      onProgress: ({ progress }) => {
        job.render.progress = progress;
      },
    });
  });
  renderQueue = run.catch(() => {});
  run.then(
    () => {
      job.render = { status: "done", progress: 1, videoUrl: `/out/${job.id}.mp4` };
      saveHistory();
    },
    (err) => {
      job.render = { status: "error", progress: 0, error: readableError(err) };
      console.error(`Render ${job.id} failed:`, err);
      saveHistory();
    },
  );
}

const inProgress = (j: Job) => j.status !== "ready" && j.status !== "error";

/** The ready version a change starts from: the one asked for, or the latest ready one. */
function baseVersion(reel: Reel, fromVersion: unknown): Job | undefined {
  const ready = reel.versions.filter((v) => v.status === "ready" && v.script);
  return ready.find((v) => v.version === Number(fromVersion)) ?? ready[ready.length - 1];
}

/** Hook + lines derived from the scenes' spoken text (one voice-over part per scene). */
function withScenes(base: SceneScript, id: string, scenes: Scene[]): SceneScript {
  const [hook = "", ...lines] = scenes.map((s) => s.spoken);
  return { ...base, id, scenes, hook, lines };
}

/** Scenes sent by the browser, checked field by field (never trusted as they are). */
function parseScenes(input: unknown): SfxScene[] | null {
  if (!Array.isArray(input) || input.length < 2 || input.length > 40) return null;
  const str = (v: unknown, max = 200) => (typeof v === "string" ? v.slice(0, max) : "");
  const scenes: SfxScene[] = [];
  for (const s of input as Record<string, unknown>[]) {
    if (!s || typeof s !== "object") return null;
    const visual = SCENE_VISUALS.find((v) => v === s.visual);
    if (!visual) return null;
    scenes.push({
      text: str(s.text),
      spoken: str(s.spoken, 400),
      visual,
      accentWord: str(s.accentWord) || null,
      chips: Array.isArray(s.chips)
        ? s.chips.slice(0, 8).map((c: { word?: unknown; found?: unknown }) => ({ word: str(c?.word, 60), found: c?.found === true }))
        : [],
      score: typeof s.score === "number" ? s.score : null,
      before: str(s.before) || null,
      after: str(s.after) || null,
      rows: Array.isArray(s.rows) ? s.rows.slice(0, 3).map((r) => str(r, 60)) : [],
      // Only names from the sound effect catalog; anything else is dropped.
      sfx: cleanSfx(s.sfx),
    });
  }
  // normalizeScenes drops sfx; withSfx puts it back on the matching scenes.
  return withSfx(scenes, normalizeScenes(scenes));
}

/** A reel as the browser sees it. */
function reelView(reel: Reel) {
  return { ...reel, title: titleOf(reel), voiceEnabled: voiceEnabled() };
}

function titleOf(reel: Reel): string {
  const named = [...reel.versions].reverse().find((v) => v.script?.hook);
  return named?.script?.hook ?? "Untitled reel";
}

// ---------------------------------------------------------------------------
// Routes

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

const NOT_FOUND = "Reel not found. It may have been made before the history was kept, or out/reels.json was removed.";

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
  const reel: Reel = { id, language, createdAt: new Date().toISOString(), versions: [] };
  reels.set(id, reel);
  const job = newJob(reel, { voiceChoice: ruleVoice() ?? "default" });

  const clipFile = req.file?.filename;
  void runJob(job, language, async () => {
    const script = await generateScript(id, description, language);
    if (clipFile) script.screenClip = `/uploads/${clipFile}`;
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
    res.status(502).json({ error: readableError(err) });
  }
});

app.get("/api/jobs/:id", (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) {
    res.status(404).json({ error: "Version not found." });
    return;
  }
  res.json(job);
});

/** Renders the MP4 of a ready version (for "Download MP4"); poll GET /api/jobs/:id for progress. */
app.post("/api/jobs/:id/render", (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) {
    res.status(404).json({ error: "Version not found." });
    return;
  }
  if (job.status !== "ready") {
    res.status(409).json({ error: "This version has no preview yet, so there is nothing to render." });
    return;
  }
  if (job.render.status === "error") job.render = { status: "idle", progress: 0 }; // retry
  startRender(job);
  res.status(202).json(job);
});

/** History: every reel, newest first, with frame-0 props for its thumbnail. */
app.get("/api/reels", (_req, res) => {
  const list = [...reels.values()]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((reel) => {
      const latest = [...reel.versions].reverse().find((v) => v.status === "ready" && v.props);
      return {
        id: reel.id,
        title: titleOf(reel),
        createdAt: reel.createdAt,
        language: reel.language,
        versions: reel.versions.length,
        status: latest ? "ready" : reel.versions.some(inProgress) ? "working" : "error",
        // The thumbnail is frame 0, which does not depend on the voice: leave the audio data out.
        thumbnail: latest?.props ? { ...latest.props, voice: null } : null,
        durationSec: latest?.props?.durationSec ?? null,
      };
    });
  res.json(list);
});

app.get("/api/reels/:id", (req, res) => {
  const reel = reels.get(req.params.id);
  if (!reel) {
    res.status(404).json({ error: NOT_FOUND });
    return;
  }
  res.json(reelView(reel));
});

app.post("/api/reels/:id/revise", express.json({ limit: "20kb" }), (req, res) => {
  const reel = reels.get(req.params.id);
  if (!reel) {
    res.status(404).json({ error: NOT_FOUND });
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
  const base = baseVersion(reel, req.body?.fromVersion);
  if (!base?.script) {
    res.status(409).json({ error: "There is no finished version to change yet." });
    return;
  }
  const baseScript = base.script;
  const job = newJob(reel, { instruction, voiceChoice: ruleVoice() ?? base.voiceChoice });

  void runJob(job, reel.language, async () => {
    const revised = await reviseScript(baseScript, instruction, reel.language, base.voiceChoice);
    if (revised.voice !== "unchanged") job.voiceChoice = revised.voice;
    if (revised.note) job.note = revised.note;
    return {
      ...withScenes(baseScript, job.id, revised.scenes),
      durationSec: revised.durationSec,
      caption: revised.caption,
      hashtags: revised.hashtags,
    };
  });
  res.status(202).json({ version: job.version, jobId: job.id });
});

/** Scenes edited by hand: a new version without Claude. The voice is redone only if the spoken text changed. */
app.post("/api/reels/:id/scenes", express.json({ limit: "200kb" }), (req, res) => {
  const reel = reels.get(req.params.id);
  if (!reel) {
    res.status(404).json({ error: NOT_FOUND });
    return;
  }
  if (reel.versions.some(inProgress)) {
    res.status(409).json({ error: "A version of this reel is still being made. Wait for it to finish." });
    return;
  }
  const base = baseVersion(reel, req.body?.fromVersion);
  if (!base?.script || !base.props) {
    res.status(409).json({ error: "There is no finished version to change yet." });
    return;
  }
  const scenes = parseScenes(req.body?.scenes);
  if (!scenes || scenes.length < 2) {
    res.status(400).json({ error: "The edited scenes are not valid. Reload the page and try again." });
    return;
  }

  const spoken = (list: Scene[]) => list.map((s) => s.spoken.trim()).join("\n");
  const sameVoice = base.props.voice && spoken(scenes) === spoken(base.script.scenes);
  const baseScript = base.script;
  const job = newJob(reel, { instruction: "Edited scenes", voiceChoice: base.voiceChoice });

  void runJob(job, reel.language, async () => withScenes(baseScript, job.id, scenes), sameVoice ? base.props.voice : null);
  res.status(202).json({ version: job.version, jobId: job.id });
});

// ---------------------------------------------------------------------------
// Rules ("from now on…"), data/rules.json

app.get("/api/rules", (_req, res) => {
  res.json(readRules());
});

/** Claude splits the instruction into single rules; they are saved active and returned. */
app.post("/api/rules", express.json({ limit: "20kb" }), async (req, res) => {
  const instruction = typeof req.body?.instruction === "string" ? req.body.instruction.trim() : "";
  if (!instruction) {
    res.status(400).json({ error: "Write or say a rule first." });
    return;
  }
  if (instruction.length > MAX_INSTRUCTION) {
    res.status(400).json({ error: `Too long (max ${MAX_INSTRUCTION} characters).` });
    return;
  }
  try {
    res.status(201).json(await addRules(instruction));
  } catch (err) {
    console.error("Rules failed:", err);
    res.status(502).json({ error: readableError(err) });
  }
});

app.patch("/api/rules/:id", express.json({ limit: "2kb" }), (req, res) => {
  if (typeof req.body?.active !== "boolean") {
    res.status(400).json({ error: "Send { active: true | false }." });
    return;
  }
  const rules = readRules();
  const rule = rules.find((r) => r.id === req.params.id);
  if (!rule) {
    res.status(404).json({ error: "Rule not found." });
    return;
  }
  rule.active = req.body.active;
  writeRules(rules);
  res.json(rule);
});

app.delete("/api/rules/:id", (req, res) => {
  const rules = readRules();
  const rest = rules.filter((r) => r.id !== req.params.id);
  if (rest.length === rules.length) {
    res.status(404).json({ error: "Rule not found." });
    return;
  }
  writeRules(rest);
  res.status(204).end();
});

// ---------------------------------------------------------------------------
// Reference library and style

const refUpload = multer({
  storage: multer.diskStorage({
    destination: refDir,
    filename: (_req, _file, cb) => cb(null, `${randomBytes(6).toString("hex")}.mp4`),
  }),
  limits: { fileSize: 300 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, file.mimetype === "video/mp4"),
});

app.get("/api/references", (_req, res) => {
  res.json(listReferences());
});

app.post("/api/references", refUpload.single("video"), (req, res) => {
  const file = req.file;
  const drop = () => file && rmSync(file.path, { force: true });
  const url = String(req.body?.url ?? "").trim();
  const note = String(req.body?.note ?? "").trim().slice(0, 1000);
  if (!file) {
    res.status(400).json({ error: "Upload the reel as an MP4 file." });
    return;
  }
  if (!/^https?:\/\/\S+$/i.test(url) || url.length > 500) {
    drop();
    res.status(400).json({ error: "Add the link to the original reel (starting with https://)." });
    return;
  }
  const id = path.basename(file.filename, ".mp4");
  res.status(201).json(addReference(id, url, note));
});

app.get("/api/references/:id/thumb.jpg", (req, res) => {
  const ref = getReference(req.params.id);
  if (!ref || !existsSync(thumbPath(ref.id))) {
    res.status(404).end();
    return;
  }
  res.sendFile(thumbPath(ref.id));
});

app.get("/api/references/:id/video.mp4", (req, res) => {
  const ref = getReference(req.params.id);
  if (!ref || !existsSync(videoPath(ref.id))) {
    res.status(404).end();
    return;
  }
  res.sendFile(videoPath(ref.id));
});

app.post("/api/references/:id/analyze", (req, res) => {
  const ref = getReference(req.params.id);
  if (!ref) {
    res.status(404).json({ error: "Reference not found." });
    return;
  }
  reanalyze(ref);
  res.status(202).json(ref);
});

app.delete("/api/references/:id", (req, res) => {
  if (!deleteReference(req.params.id)) {
    res.status(404).json({ error: "Reference not found." });
    return;
  }
  res.status(204).end();
});

app.get("/api/style", (_req, res) => {
  res.json({ style: readStyle(), saved: hasStyleFile() });
});

/** Claude merges all analyses into proposed rules; nothing is saved until PUT /api/style. */
app.post("/api/style/propose", async (_req, res) => {
  try {
    res.json(await proposeStyle());
  } catch (err) {
    console.error("Style merge failed:", err);
    res.status(502).json({ error: readableError(err) });
  }
});

app.put("/api/style", express.json({ limit: "50kb" }), (req, res) => {
  if (!req.body?.style || typeof req.body.style !== "object") {
    res.status(400).json({ error: "No style to save." });
    return;
  }
  // Clamped again here: whatever the browser sends, only values within the safe limits are saved.
  res.json({ style: writeStyle(safeStyle(req.body.style)), saved: true });
});

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  res.status(400).json({ error: readableError(err) || "Bad request." });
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
