import type { Version } from "./types.ts";

const STEPS = ["Script", "Voice", "Preview", "Render"] as const;
type StepState = "done" | "current" | "failed" | "todo" | "skipped";

/** Where a version is: which step runs now, which are done, which failed. */
function stepStates(v: Version, voiceEnabled: boolean): StepState[] {
  const voice: StepState = voiceEnabled || v.props?.voice ? "done" : "skipped";
  if (v.status === "queued" || v.status === "scripting") return ["current", "todo", "todo", "todo"];
  if (v.status === "voicing") return ["done", "current", "todo", "todo"];
  if (v.status === "error") return v.script ? ["done", "failed", "todo", "todo"] : ["failed", "todo", "todo", "todo"];
  switch (v.render.status) {
    case "idle":
      return ["done", voice, "current", "todo"];
    case "queued":
    case "rendering":
      return ["done", voice, "done", "current"];
    case "done":
      return ["done", voice, "done", "done"];
    case "error":
      return ["done", voice, "done", "failed"];
  }
}

const DETAIL: Partial<Record<Version["status"], string>> = {
  queued: "Waiting…",
  scripting: "Claude is writing the script…",
  voicing: "Recording the voice-over…",
};

export function Steps({ version, voiceEnabled }: { version: Version; voiceEnabled: boolean }) {
  const states = stepStates(version, voiceEnabled);
  const r = version.render;
  const detail =
    DETAIL[version.status] ??
    (r.status === "queued"
      ? "Waiting for another render to finish…"
      : r.status === "rendering"
        ? `Rendering MP4… ${Math.round(r.progress * 100)}%`
        : version.status === "ready" && r.status === "idle"
          ? "Preview ready. Click “Download MP4” to render the video."
          : r.status === "done"
            ? "MP4 rendered."
            : null);

  return (
    <section className="steps-box" aria-label="Progress">
      <ol className="steps">
        {STEPS.map((name, i) => (
          <li key={name} className={`step ${states[i]}`} aria-current={states[i] === "current" ? "step" : undefined}>
            <span className="step-dot">{states[i] === "done" ? "✓" : states[i] === "failed" ? "✕" : i + 1}</span>
            <span>
              {name}
              {states[i] === "skipped" && <small> (off)</small>}
            </span>
          </li>
        ))}
      </ol>
      {detail && <p className="step-detail">v{version.version}: {detail}</p>}
      {r.status === "rendering" && <progress value={r.progress} max={1} />}
    </section>
  );
}
