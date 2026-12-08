import { useEffect, useRef, useState } from "react";

type Job = {
  id: string;
  status: "queued" | "scripting" | "rendering" | "done" | "error";
  progress: number;
  error?: string;
  script?: { hook: string; lines: string[]; durationSec: number };
  videoUrl?: string;
};

type Idea = { title: string; hook: string; summary: string };

const STATUS_TEXT: Record<Job["status"], string> = {
  queued: "Waiting in queue…",
  scripting: "Writing the script with Claude…",
  rendering: "Rendering video",
  done: "Done",
  error: "Failed",
};

export function App() {
  const [description, setDescription] = useState("");
  const [language, setLanguage] = useState<"de" | "en">("de");
  const [clip, setClip] = useState<File | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [ideasLoading, setIdeasLoading] = useState(false);
  const [ideasError, setIdeasError] = useState<string | null>(null);

  const busy = submitting || (job !== null && job.status !== "done" && job.status !== "error");

  // Poll the job until it finishes.
  useEffect(() => {
    if (!job || job.status === "done" || job.status === "error") return;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/jobs/${job.id}`);
        if (res.ok) setJob(await res.json());
      } catch {
        /* keep polling */
      }
    }, 1000);
    return () => clearTimeout(timer);
  }, [job]);

  async function suggestIdeas() {
    setIdeasError(null);
    setIdeasLoading(true);
    try {
      const res = await fetch("/api/ideas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lang: language, topic: description.trim() || undefined }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setIdeas(body as Idea[]);
    } catch (err) {
      setIdeasError(err instanceof Error ? err.message : String(err));
    } finally {
      setIdeasLoading(false);
    }
  }

  function makeReel(idea: Idea) {
    const desc = `${idea.title}\n\nHook: ${idea.hook}\n\n${idea.summary}`;
    setDescription(desc);
    void startGenerate(desc);
  }

  function generate(e: React.FormEvent) {
    e.preventDefault();
    void startGenerate(description);
  }

  async function startGenerate(desc: string) {
    setSubmitError(null);
    setJob(null);
    setSubmitting(true);
    try {
      const form = new FormData();
      form.append("description", desc);
      form.append("language", language);
      if (clip) form.append("clip", clip);
      const res = await fetch("/api/generate", { method: "POST", body: form });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setJob({ id: body.id, status: "queued", progress: 0 });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main>
      <h1>Reel Generator</h1>
      <form onSubmit={generate}>
        <label>
          Description
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What should the reel be about? E.g. rezumo compares your CV with a job ad and shows what to improve."
            rows={6}
            maxLength={3000}
            required
          />
        </label>

        <div className="row">
          <label>
            Language
            <select value={language} onChange={(e) => setLanguage(e.target.value as "de" | "en")}>
              <option value="de">Deutsch</option>
              <option value="en">English</option>
            </select>
          </label>

          <label>
            Screen clip (optional)
            <input
              ref={fileInput}
              type="file"
              accept="video/*"
              onChange={(e) => setClip(e.target.files?.[0] ?? null)}
            />
          </label>
          {clip && (
            <button
              type="button"
              className="link"
              onClick={() => {
                setClip(null);
                if (fileInput.current) fileInput.current.value = "";
              }}
            >
              Remove clip
            </button>
          )}
        </div>

        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <button type="submit" disabled={busy || !description.trim()} style={{ flex: "1 1 160px" }}>
            {busy ? "Generating…" : "Generate"}
          </button>
          <button
            type="button"
            onClick={suggestIdeas}
            disabled={ideasLoading}
            style={{
              flex: "1 1 160px",
              background: "transparent",
              color: "var(--accent)",
              border: "1px solid var(--accent)",
            }}
          >
            {ideasLoading ? "Thinking of ideas…" : "Suggest 3 ideas"}
          </button>
        </div>
      </form>

      {ideasError && <p className="error" style={{ marginTop: 12 }}>{ideasError}</p>}

      {ideas.length > 0 && (
        <section
          style={{
            marginTop: 20,
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
            gap: 12,
            opacity: ideasLoading ? 0.5 : 1,
          }}
        >
          {ideas.map((idea, i) => (
            <article
              key={`${i}-${idea.title}`}
              style={{
                background: "var(--card)",
                border: "1px solid var(--border)",
                borderRadius: 12,
                padding: 16,
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <h3 style={{ margin: 0, fontSize: 16 }}>{idea.title}</h3>
              <p style={{ margin: 0, fontWeight: 700 }}>“{idea.hook}”</p>
              <p style={{ margin: 0, color: "var(--muted)", fontSize: 14, flex: 1 }}>{idea.summary}</p>
              <button type="button" onClick={() => makeReel(idea)} disabled={busy}>
                Make this reel
              </button>
            </article>
          ))}
        </section>
      )}

      {submitError && <p className="error">{submitError}</p>}

      {job && (
        <section className="status">
          <p>
            <strong>{STATUS_TEXT[job.status]}</strong>
            {job.status === "rendering" && ` ${Math.round(job.progress * 100)}%`}
          </p>
          {job.status === "rendering" && <progress value={job.progress} max={1} />}
          {job.error && <p className="error">{job.error}</p>}

          {job.script && (
            <details open={job.status !== "done"}>
              <summary>Script ({job.script.durationSec}s)</summary>
              <p className="hook">{job.script.hook}</p>
              <ol>
                {job.script.lines.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ol>
            </details>
          )}

          {job.videoUrl && (
            <div className="result">
              <video src={job.videoUrl} controls playsInline />
              <a className="button" href={job.videoUrl} download={`reel-${job.id}.mp4`}>
                Download MP4
              </a>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
