import { useEffect, useRef, useState } from "react";
import type { ReelStyle } from "../src/scenes/style.ts";
import { STYLE_LIMITS } from "../src/scenes/style.ts";
import { diffLines } from "./diff.ts";
import { api, errorText, postJson } from "./http.ts";

type Analysis = {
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

type Reference = {
  id: string;
  url: string;
  note: string;
  createdAt: string;
  durationSec: number | null;
  status: "analyzing" | "ready" | "error";
  error?: string;
  analysis?: Analysis;
};

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

/** The style as shown in the diff: without the timestamp, which changes every time. */
const forDiff = (s: ReelStyle) => {
  const { updatedAt: _u, ...rest } = s;
  return JSON.stringify(rest, null, 2);
};

export function ReferencesPage() {
  const [refs, setRefs] = useState<Reference[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // Load the list, and keep polling while an analysis runs.
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function load() {
      try {
        const list = await api<Reference[]>("/api/references");
        if (cancelled) return;
        setRefs(list);
        setListError(null);
        if (list.some((r) => r.status === "analyzing")) timer = setTimeout(load, 2000);
      } catch (err) {
        if (!cancelled) setListError(errorText(err));
      }
    }
    void load();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [reloadKey]);

  const reload = () => setReloadKey((k) => k + 1);

  async function remove(ref: Reference) {
    if (!window.confirm("Delete this reference and its video? This cannot be undone. The current style stays as it is.")) return;
    try {
      await api(`/api/references/${encodeURIComponent(ref.id)}`, { method: "DELETE" });
      reload();
    } catch (err) {
      setListError(errorText(err));
    }
  }

  async function analyzeAgain(ref: Reference) {
    try {
      await postJson(`/api/references/${encodeURIComponent(ref.id)}/analyze`, {});
      reload();
    } catch (err) {
      setListError(errorText(err));
    }
  }

  const readyCount = refs?.filter((r) => r.status === "ready").length ?? 0;

  return (
    <main className="wide references-page">
      <h1>References</h1>
      <p className="muted">
        Reels whose style the generator should learn. Each upload is analysed by Claude; “Update style” merges all analyses into
        the style rules every new reel follows.
      </p>

      <AddReference onAdded={reload} />

      <StylePanel readyCount={readyCount} />

      <section className="panel">
        <h2>Library</h2>
        {listError && <p className="error">{listError}</p>}
        {!refs && !listError && <p>Loading…</p>}
        {refs?.length === 0 && <p className="muted">No references yet.</p>}
        <ul className="ref-list">
          {refs?.map((r) => (
            <li key={r.id} className="ref-card">
              <a className="ref-thumb" href={`/api/references/${encodeURIComponent(r.id)}/video.mp4`} target="_blank" rel="noreferrer">
                {r.status !== "analyzing" || r.durationSec ? (
                  <img src={`/api/references/${encodeURIComponent(r.id)}/thumb.jpg`} alt="" loading="lazy" />
                ) : null}
              </a>
              <div className="ref-body">
                <div className="ref-head">
                  <a href={r.url} target="_blank" rel="noreferrer noopener" className="ref-link">
                    {shortUrl(r.url)}
                  </a>
                  <span className={`badge ${r.status}`}>
                    {r.status === "analyzing" ? "Analysing…" : r.status === "ready" ? "Analysed" : "Failed"}
                  </span>
                </div>
                <span className="muted small-text">
                  {dateFormat.format(new Date(r.createdAt))}
                  {r.durationSec ? ` · ${Math.round(r.durationSec)}s` : ""}
                </span>
                {r.note && <p className="small-text">“{r.note}”</p>}
                {r.status === "error" && <p className="error small-text">{r.error}</p>}
                {r.analysis && <AnalysisView a={r.analysis} />}
                <div className="ref-actions">
                  {r.status === "error" && (
                    <button type="button" className="secondary small" onClick={() => analyzeAgain(r)}>
                      Analyse again
                    </button>
                  )}
                  <button type="button" className="danger small" onClick={() => remove(r)} disabled={r.status === "analyzing"}>
                    Delete
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}

function AddReference({ onAdded }: { onAdded: () => void }) {
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setError(null);
    setSending(true);
    try {
      const form = new FormData();
      form.append("url", url.trim());
      form.append("note", note.trim());
      form.append("video", file);
      await api("/api/references", { method: "POST", body: form });
      setUrl("");
      setNote("");
      setFile(null);
      if (fileInput.current) fileInput.current.value = "";
      onAdded();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <h2 className="form-title">Add a reference</h2>
      <div className="row">
        <label className="grow">
          Link to the reel
          <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.tiktok.com/@…/video/…" required />
        </label>
        <label>
          Video (MP4)
          <input ref={fileInput} type="file" accept="video/mp4" onChange={(e) => setFile(e.target.files?.[0] ?? null)} required />
        </label>
      </div>
      <label>
        Note (optional)
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          maxLength={1000}
          placeholder="What do you like about it? e.g. “fast cuts, hook in the first second”"
        />
      </label>
      <button type="submit" disabled={sending || !file || !url.trim()}>
        {sending ? "Uploading…" : "Add and analyse"}
      </button>
      {error && <p className="error">{error}</p>}
    </form>
  );
}

function AnalysisView({ a }: { a: Analysis }) {
  return (
    <details className="analysis">
      <summary>{a.summary}</summary>
      <dl>
        <dt>Hook</dt>
        <dd>{a.hook}</dd>
        <dt>Pacing</dt>
        <dd>about {a.pacingSecPerScene} s per scene</dd>
        <dt>Text</dt>
        <dd>
          {a.textSize} (~{a.textSizePx}px), {a.textPosition}
        </dd>
        <dt>Colours</dt>
        <dd className="swatches">
          {a.colors.map((c) => (
            <span key={c} className="swatch">
              <i style={{ background: c }} /> {c}
            </span>
          ))}
        </dd>
        <dt>Transitions</dt>
        <dd>{a.transitions}</dd>
        <dt>Recurring</dt>
        <dd>{a.recurringElements.join(", ") || "—"}</dd>
      </dl>
    </details>
  );
}

function StylePanel({ readyCount }: { readyCount: number }) {
  const [current, setCurrent] = useState<{ style: ReelStyle; saved: boolean } | null>(null);
  const [proposal, setProposal] = useState<{ current: ReelStyle; proposed: ReelStyle } | null>(null);
  const [busy, setBusy] = useState<"propose" | "apply" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    api<{ style: ReelStyle; saved: boolean }>("/api/style").then(setCurrent, (err) => setError(errorText(err)));
  }, []);

  async function propose() {
    setError(null);
    setMessage(null);
    setBusy("propose");
    try {
      setProposal(await postJson<{ current: ReelStyle; proposed: ReelStyle }>("/api/style/propose", {}));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(null);
    }
  }

  async function apply() {
    if (!proposal) return;
    setError(null);
    setBusy("apply");
    try {
      const saved = await api<{ style: ReelStyle; saved: boolean }>("/api/style", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ style: proposal.proposed }),
      });
      setCurrent(saved);
      setProposal(null);
      setMessage("Saved to data/style.json. New reels and new versions use it.");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(null);
    }
  }

  const diff = proposal ? diffLines(forDiff(proposal.current), forDiff(proposal.proposed)) : null;
  const changed = diff?.some((l) => l.kind !== "same");

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Style</h2>
        <button type="button" onClick={propose} disabled={busy !== null || readyCount === 0 || Boolean(proposal)}>
          {busy === "propose" ? "Claude is merging…" : "Update style"}
        </button>
      </div>
      <p className="muted small-text">
        {current
          ? current.saved
            ? `Current style from ${current.style.basedOn} reference(s)${current.style.updatedAt ? `, ${dateFormat.format(new Date(current.style.updatedAt))}` : ""}.`
            : "No style.json yet: reels use the default style."
          : "Loading…"}{" "}
        Safe limits: text {STYLE_LIMITS.fontSizePx.min}–{STYLE_LIMITS.fontSizePx.max} px, scenes {STYLE_LIMITS.sceneSec.min}–
        {STYLE_LIMITS.sceneSec.max} s.
      </p>
      {readyCount === 0 && <p className="muted small-text">Add a reference and wait for its analysis to update the style.</p>}
      {error && <p className="error">{error}</p>}
      {message && <p className="note">{message}</p>}

      {diff && (
        <>
          <p className="small-text">
            {changed ? "Proposed changes to data/style.json:" : "The references confirm the current style: nothing would change."}
          </p>
          <pre className="diff">
            {diff.map((l, i) => (
              <span key={i} className={`diff-${l.kind}`}>
                {l.kind === "added" ? "+ " : l.kind === "removed" ? "- " : "  "}
                {l.text}
                {"\n"}
              </span>
            ))}
          </pre>
          <div className="actions">
            <button type="button" onClick={apply} disabled={busy !== null || !changed}>
              {busy === "apply" ? "Saving…" : "Apply"}
            </button>
            <button type="button" className="secondary" onClick={() => setProposal(null)} disabled={busy !== null}>
              Discard
            </button>
          </div>
        </>
      )}

      {!diff && current && (
        <details>
          <summary className="small-text">Show current style.json</summary>
          <pre className="diff">{forDiff(current.style)}</pre>
        </details>
      )}
    </section>
  );
}

function shortUrl(url: string): string {
  try {
    const u = new URL(url);
    const tail = u.pathname.length > 32 ? `${u.pathname.slice(0, 30)}…` : u.pathname;
    return `${u.hostname.replace(/^www\./, "")}${tail}`;
  } catch {
    return url;
  }
}
