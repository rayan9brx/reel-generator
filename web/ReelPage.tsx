import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";

type Version = {
  id: string;
  version: number;
  status: "queued" | "scripting" | "rendering" | "done" | "error";
  progress: number;
  error?: string;
  script?: { hook: string; lines: string[]; durationSec: number };
  videoUrl?: string;
  instruction?: string;
  note?: string;
};
type Reel = { id: string; language: "de" | "en"; versions: Version[] };

const STATUS_TEXT: Record<Version["status"], string> = {
  queued: "Waiting in queue…",
  scripting: "Writing the script and voice-over…",
  rendering: "Rendering video",
  done: "Done",
  error: "Failed",
};

const inProgress = (v: Version) => v.status !== "done" && v.status !== "error";

export function ReelPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [reel, setReel] = useState<Reel | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [instruction, setInstruction] = useState("");
  const [reviseError, setReviseError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [enlarged, setEnlarged] = useState(false);

  useEffect(() => {
    if (!enlarged) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setEnlarged(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enlarged]);

  // Load the reel, then keep polling while any version is still being made.
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function load() {
      try {
        const res = await fetch(`/api/reels/${encodeURIComponent(id)}`);
        const body = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setLoadError(body.error ?? `HTTP ${res.status}`);
          return;
        }
        setReel(body as Reel);
        setLoadError(null);
        if ((body as Reel).versions.some(inProgress)) timer = setTimeout(load, 1000);
      } catch {
        if (!cancelled) timer = setTimeout(load, 2000);
      }
    }
    void load();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [id, reloadKey]);

  const versions = reel?.versions ?? [];
  const latest = versions[versions.length - 1];
  // Default to the newest version; a finished new version takes over automatically via `selected` reset on submit.
  const current = versions.find((v) => v.version === selected) ?? latest;
  const pending = versions.find(inProgress);
  const lastDone = [...versions].reverse().find((v) => v.status === "done");
  // While a version is being made, keep showing the last finished video (if any).
  const shown = current && current.status === "done" ? current : pending ? lastDone : current;

  async function applyChanges(e: React.FormEvent) {
    e.preventDefault();
    if (!shown) return;
    setReviseError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/reels/${encodeURIComponent(id)}/revise`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instruction, fromVersion: shown.version }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setInstruction("");
      setSelected(null); // follow the new version
      setReloadKey((k) => k + 1); // restart polling
    } catch (err) {
      setReviseError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  }

  function enlarge() {
    const video = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (!video) return;
    if (video.requestFullscreen) {
      // If the browser refuses fullscreen, fall back to an in-page enlarged view.
      video.requestFullscreen().catch(() => setEnlarged(true));
    } else if (video.webkitEnterFullscreen) {
      video.webkitEnterFullscreen(); // iOS Safari
    } else {
      setEnlarged(true);
    }
  }

  if (loadError) {
    return (
      <main>
        <p className="error">{loadError}</p>
        <button type="button" onClick={() => navigate("/")}>New reel</button>
      </main>
    );
  }
  if (!reel || !current) return <main><p>Loading…</p></main>;

  return (
    <main className="reel-page">
      <div className="reel-header">
        <h1>Your reel</h1>
        <button type="button" className="secondary" onClick={() => navigate("/")}>
          New reel
        </button>
      </div>

      <section className="player">
        {shown?.videoUrl ? (
          <>
            <div className={enlarged ? "video-wrap enlarged" : "video-wrap"}>
              <video key={shown.videoUrl} ref={videoRef} src={shown.videoUrl} controls playsInline />
              {enlarged && (
                <button type="button" className="close-enlarged" onClick={() => setEnlarged(false)}>
                  Close
                </button>
              )}
              {pending && (
                <div className="video-overlay">
                  <span>Making v{pending.version}…</span>
                </div>
              )}
            </div>
            <div className="actions">
              <button type="button" className="secondary" onClick={enlarge}>
                Enlarge
              </button>
              <a className="button" href={shown.videoUrl} download={`reel-${shown.id}.mp4`}>
                Download MP4
              </a>
            </div>
          </>
        ) : (
          <div className="video-wrap placeholder">
            <span>{current.status === "error" ? "No video" : "Your reel is being made…"}</span>
          </div>
        )}
      </section>

      {pending && (
        <section className="status">
          <p>
            <strong>
              v{pending.version}: {STATUS_TEXT[pending.status]}
            </strong>
            {pending.status === "rendering" && ` ${Math.round(pending.progress * 100)}%`}
          </p>
          {pending.status === "rendering" && <progress value={pending.progress} max={1} />}
        </section>
      )}

      {versions.filter((v) => v.status === "error").map((v) =>
        v === latest ? (
          <section className="status" key={v.id}>
            <p className="error">
              v{v.version} failed: {v.error}
            </p>
          </section>
        ) : null,
      )}

      {versions.length > 1 && (
        <nav className="versions" aria-label="Versions">
          {versions.map((v) => (
            <button
              key={v.id}
              type="button"
              className={v.version === shown?.version ? "version active" : "version"}
              onClick={() => setSelected(v.version)}
              disabled={v.status !== "done"}
              aria-pressed={v.version === shown?.version}
            >
              v{v.version}
              {inProgress(v) ? " …" : v.status === "error" ? " ✕" : ""}
            </button>
          ))}
        </nav>
      )}

      {versions.length > 1 && shown && (
        <p className="note">
          v{shown.version}: {shown.instruction ? `“${shown.instruction}”` : "first version"}
        </p>
      )}
      {shown?.note && <p className="note">Note: {shown.note}</p>}

      <form className="revise" onSubmit={applyChanges}>
        <label>
          Change something
          <textarea
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            placeholder='e.g. "make the hook shorter" or "use a male voice"'
            rows={3}
            maxLength={3000}
          />
        </label>
        <button type="submit" disabled={submitting || Boolean(pending) || !shown || !instruction.trim()}>
          {submitting ? "Sending…" : pending ? "Working on it…" : "Apply changes"}
        </button>
        {reviseError && <p className="error">{reviseError}</p>}
      </form>

      {shown?.script && (
        <details className="script">
          <summary>
            Script v{shown.version} ({Math.round(shown.script.durationSec)}s)
          </summary>
          <p className="hook">{shown.script.hook}</p>
          <ol>
            {shown.script.lines.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ol>
        </details>
      )}
    </main>
  );
}
