import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { api, errorText, postJson } from "./http.ts";
import { CaptionBox } from "./CaptionBox.tsx";
import { ReelPreview } from "./ReelPreview.tsx";
import { SceneEditor } from "./SceneEditor.tsx";
import { Steps } from "./Steps.tsx";
import { inProgress, rendering, type Reel, type ReelProps, type Scene, type Version } from "./types.ts";

export function ReelPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [reel, setReel] = useState<Reel | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [instruction, setInstruction] = useState("");
  /** Also save the instruction as a rule for all future reels. */
  const [remember, setRemember] = useState(false);
  /** Result of saving it as a rule (the revision itself does not wait for it). */
  const [ruleNote, setRuleNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  /** Edited scenes of the shown version; null = no edits. */
  const [draft, setDraft] = useState<Scene[] | null>(null);
  /** The version whose MP4 should download as soon as its render is done. */
  const downloadWanted = useRef<string | null>(null);

  // Load the reel, then keep polling while a version or a render is still running.
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function load() {
      try {
        const body = await api<Reel>(`/api/reels/${encodeURIComponent(id)}`);
        if (cancelled) return;
        setReel(body);
        setLoadError(null);
        if (body.versions.some((v) => inProgress(v) || rendering(v))) timer = setTimeout(load, 1000);
      } catch (err) {
        if (cancelled) return;
        // Not found is final; anything else (server restarting) is retried.
        if (/not found/i.test(errorText(err))) setLoadError(errorText(err));
        else timer = setTimeout(load, 2000);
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
  const pending = versions.find(inProgress);
  const lastReady = [...versions].reverse().find((v) => v.status === "ready");
  const picked = versions.find((v) => v.version === selected && v.status === "ready");
  // The version on screen: the one picked, else the newest ready one (also while a new one is made).
  const shown: Version | undefined = picked ?? lastReady;
  // The steps follow whatever is happening: a version being made, else the one on screen.
  const stepsFor = pending ?? (latest?.status === "error" && latest !== shown ? latest : shown) ?? latest;

  // Drop edits when another version comes on screen.
  useEffect(() => setDraft(null), [shown?.id]);

  // Start the download once the wanted render is done.
  useEffect(() => {
    const want = versions.find((v) => v.id === downloadWanted.current);
    if (want?.render.status === "done" && want.render.videoUrl) {
      downloadWanted.current = null;
      saveFile(want.render.videoUrl, `reel-${want.id}.mp4`);
    } else if (want?.render.status === "error") {
      downloadWanted.current = null;
    }
  }, [versions]);

  const scenes = draft ?? shown?.script?.scenes ?? [];
  const previewProps = useMemo<ReelProps | null>(() => {
    if (!shown?.props) return null;
    if (!draft) return shown.props;
    // The reel keeps scenes only while their spoken text matches hook + lines, so derive those too.
    const [hook = "", ...lines] = draft.map((s) => s.spoken);
    return { ...shown.props, scenes: draft, hook, lines };
  }, [shown?.props, draft]);
  const edited = Boolean(draft && shown?.script && JSON.stringify(draft) !== JSON.stringify(shown.script.scenes));

  async function run(action: () => Promise<unknown>) {
    setActionError(null);
    setSubmitting(true);
    try {
      await action();
      setSelected(null); // follow the new version
      setReloadKey((k) => k + 1); // restart polling
      return true;
    } catch (err) {
      setActionError(errorText(err));
      return false;
    } finally {
      setSubmitting(false);
    }
  }

  async function revise(e: React.FormEvent) {
    e.preventDefault();
    if (!shown) return;
    setRuleNote(null);
    const text = instruction;
    const ok = await run(() =>
      postJson(`/api/reels/${encodeURIComponent(id)}/revise`, { instruction: text, fromVersion: shown.version }),
    );
    if (!ok) return;
    setInstruction("");
    if (remember) {
      setRemember(false);
      // Claude splits it into rules in the background; the revision already started.
      postJson<{ text: string }[]>("/api/rules", { instruction: text }).then(
        (rules) => setRuleNote({ ok: true, text: `Saved for all future reels: ${rules.map((r) => `“${r.text}”`).join(", ")}` }),
        (err) => setRuleNote({ ok: false, text: `Could not save it as a rule: ${errorText(err)}` }),
      );
    }
  }

  async function applyScenes() {
    if (!shown || !draft) return;
    await run(() => postJson(`/api/reels/${encodeURIComponent(id)}/scenes`, { scenes: draft, fromVersion: shown.version }));
  }

  async function download() {
    if (!shown) return;
    if (shown.render.status === "done" && shown.render.videoUrl) {
      saveFile(shown.render.videoUrl, `reel-${shown.id}.mp4`);
      return;
    }
    downloadWanted.current = shown.id;
    setActionError(null);
    try {
      await postJson(`/api/jobs/${encodeURIComponent(shown.id)}/render`, {});
      setReloadKey((k) => k + 1);
    } catch (err) {
      downloadWanted.current = null;
      setActionError(errorText(err));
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
  if (!reel || !latest) return <main><p>Loading…</p></main>;

  const busy = Boolean(pending) || submitting;
  const r = shown?.render;
  const failed = versions.filter((v) => v.status === "error" && v === latest);

  return (
    <main className="reel-page">
      <div className="reel-header">
        <h1>{reel.title}</h1>
        <button type="button" className="secondary" onClick={() => navigate("/")}>
          New reel
        </button>
      </div>

      {stepsFor && <Steps version={stepsFor} voiceEnabled={reel.voiceEnabled} />}

      {failed.map((v) => (
        <p className="error panel" key={v.id}>
          v{v.version} failed: {v.error}
        </p>
      ))}

      <section className="player">
        <div className="video-wrap">
          {previewProps ? (
            <ReelPreview props={previewProps} />
          ) : (
            <div className="placeholder">
              <span>{latest.status === "error" ? "No preview" : "Your reel is being made…"}</span>
            </div>
          )}
          {pending && shown && (
            <div className="video-overlay">
              <span>Making v{pending.version}…</span>
            </div>
          )}
        </div>

        {shown && (
          <div className="actions">
            <button type="button" onClick={download} disabled={Boolean(r && rendering(shown)) || edited}>
              {r?.status === "queued"
                ? "Waiting to render…"
                : r?.status === "rendering"
                  ? `Rendering… ${Math.round(r.progress * 100)}%`
                  : "Download MP4"}
            </button>
          </div>
        )}
        {edited && <p className="note">Apply your scene changes first: the MP4 is rendered from a saved version.</p>}
        {r?.status === "error" && <p className="error">Render failed: {r.error}</p>}
        {actionError && <p className="error">{actionError}</p>}
      </section>

      {versions.length > 1 && (
        <nav className="versions" aria-label="Versions">
          {versions.map((v) => (
            <button
              key={v.id}
              type="button"
              className={v.version === shown?.version ? "version active" : "version"}
              onClick={() => setSelected(v.version)}
              disabled={v.status !== "ready"}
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

      {shown?.script && <CaptionBox caption={shown.script.caption} hashtags={shown.script.hashtags} />}

      {shown?.script && scenes.length > 0 && (
        <section className="panel">
          <div className="panel-head">
            <h2>Scenes</h2>
            <span className="muted small-text">The preview updates as you type.</span>
          </div>
          <SceneEditor scenes={scenes} original={shown.script.scenes} onChange={setDraft} disabled={busy} />
          <div className="actions sticky-actions">
            <button type="button" onClick={applyScenes} disabled={!edited || busy}>
              {submitting ? "Sending…" : pending ? "Working on it…" : "Apply"}
            </button>
            <button type="button" className="secondary" onClick={() => setDraft(null)} disabled={!edited || busy}>
              Reset
            </button>
          </div>
          <p className="muted small-text">
            Apply saves a new version. The voice-over is recorded again only if you changed what the voice says.
          </p>
        </section>
      )}

      <form className="revise" onSubmit={revise}>
        <label>
          Or ask Claude to change something
          <textarea
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            placeholder='e.g. "make the hook shorter" or "use a male voice"'
            rows={3}
            maxLength={3000}
          />
        </label>
        <div className="revise-actions">
          <button type="submit" disabled={busy || !shown || !instruction.trim()}>
            {submitting ? "Sending…" : pending ? "Working on it…" : "Apply changes"}
          </button>
          <label className="checkbox">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} disabled={busy} />
            Für alle zukünftigen Reels merken
          </label>
        </div>
        {ruleNote && <p className={ruleNote.ok ? "note" : "error"}>{ruleNote.text}</p>}
      </form>
    </main>
  );
}

function saveFile(url: string, name: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
