import { useEffect, useRef, useState } from "react";
import { api, errorText, postJson } from "./http.ts";

export type Rule = {
  id: string;
  text: string;
  category: "script" | "voice" | "sound" | "design" | "objects";
  active: boolean;
  createdAt: string;
};

const CATEGORY_LABEL: Record<Rule["category"], string> = {
  script: "Script",
  voice: "Voice",
  sound: "Sound",
  design: "Design",
  objects: "Objects",
};

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

export function RulesPage() {
  const [rules, setRules] = useState<Rule[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<Rule[]>([]);

  useEffect(() => {
    api<Rule[]>("/api/rules").then(setRules, (err) => setListError(errorText(err)));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setAdded([]);
    setSending(true);
    try {
      const created = await postJson<Rule[]>("/api/rules", { instruction: text });
      setRules((list) => [...(list ?? []), ...created]);
      setAdded(created);
      setText("");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSending(false);
    }
  }

  async function toggle(rule: Rule) {
    setListError(null);
    try {
      const saved = await api<Rule>(`/api/rules/${encodeURIComponent(rule.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !rule.active }),
      });
      setRules((list) => list?.map((r) => (r.id === saved.id ? saved : r)) ?? null);
    } catch (err) {
      setListError(errorText(err));
    }
  }

  async function remove(rule: Rule) {
    if (!window.confirm(`Delete the rule “${rule.text}”? This cannot be undone.`)) return;
    setListError(null);
    try {
      await api(`/api/rules/${encodeURIComponent(rule.id)}`, { method: "DELETE" });
      setRules((list) => list?.filter((r) => r.id !== rule.id) ?? null);
    } catch (err) {
      setListError(errorText(err));
    }
  }

  const activeCount = rules?.filter((r) => r.active).length ?? 0;

  return (
    <main className="rules-page">
      <h1>Rules</h1>
      <p className="muted">
        Instructions for every future reel and every new version, e.g. “from now on no emojis, no error sound, hook always
        a question”. Claude splits them into single rules.
      </p>

      <form onSubmit={submit}>
        <label>
          New rule
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={3}
            maxLength={2000}
            placeholder="Ab jetzt keine Emojis, kein Fehler-Sound, Hook immer als Frage"
          />
        </label>
        <div className="actions">
          <button type="submit" disabled={sending || !text.trim()}>
            {sending ? "Claude is splitting it…" : "Save rules"}
          </button>
          <Dictation onText={(t) => setText((prev) => (prev.trim() ? `${prev.trim()} ${t}` : t))} disabled={sending} />
        </div>
        {error && <p className="error">{error}</p>}
        {added.length > 0 && (
          <p className="note">
            Saved {added.length} rule{added.length === 1 ? "" : "s"}: {added.map((r) => `“${r.text}”`).join(", ")}
          </p>
        )}
      </form>

      <section className="panel">
        <div className="panel-head">
          <h2>All rules</h2>
          {rules && (
            <span className="muted small-text">
              {activeCount} of {rules.length} active
            </span>
          )}
        </div>
        {listError && <p className="error">{listError}</p>}
        {!rules && !listError && <p className="muted small-text">Loading…</p>}
        {rules?.length === 0 && <p className="muted small-text">No rules yet.</p>}
        {rules && rules.length > 0 && (
          <ul className="rule-list">
            {rules.map((r) => (
              <li key={r.id} className={r.active ? "rule-item" : "rule-item inactive"}>
                <label className="rule-toggle" title={r.active ? "Turn off" : "Turn on"}>
                  <input type="checkbox" checked={r.active} onChange={() => toggle(r)} />
                  <span className="rule-text">{r.text}</span>
                </label>
                <span className={`badge rule-cat ${r.category}`}>{CATEGORY_LABEL[r.category]}</span>
                {r.createdAt && <span className="muted small-text">{dateFormat.format(new Date(r.createdAt))}</span>}
                <button type="button" className="danger small" onClick={() => remove(r)}>
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

// ---------------------------------------------------------------------------
// Dictation with the browser's Web Speech API (Chrome, Edge, Safari). Not in TypeScript's DOM lib.

type SpeechResultEvent = { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> };
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: SpeechResultEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
};
type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | undefined {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

function Dictation({ onText, disabled }: { onText: (text: string) => void; disabled?: boolean }) {
  const [lang, setLang] = useState<"de-DE" | "en-US">("de-DE");
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);
  const Ctor = recognitionCtor();

  useEffect(() => () => rec.current?.stop(), []);

  function start() {
    if (!Ctor) return;
    setError(null);
    const r = new Ctor();
    r.lang = lang;
    r.continuous = true;
    r.interimResults = false;
    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i]!;
        if (res.isFinal) onText(res[0].transcript.trim());
      }
    };
    r.onerror = (e) => {
      setError(
        e.error === "not-allowed" || e.error === "service-not-allowed"
          ? "Microphone access was blocked. Allow it in the browser's site settings."
          : e.error === "no-speech"
            ? "Didn't hear anything. Try again."
            : `Speech recognition failed (${e.error}).`,
      );
    };
    r.onend = () => setListening(false);
    rec.current = r;
    r.start();
    setListening(true);
  }

  function stop() {
    rec.current?.stop();
  }

  if (!Ctor) return <p className="muted small-text">Voice input isn't supported in this browser (try Chrome or Edge).</p>;

  return (
    <div className="dictation">
      <select value={lang} onChange={(e) => setLang(e.target.value as "de-DE" | "en-US")} disabled={listening} aria-label="Speech language">
        <option value="de-DE">Deutsch</option>
        <option value="en-US">English</option>
      </select>
      <button
        type="button"
        className={listening ? "mic listening" : "mic secondary"}
        onClick={listening ? stop : start}
        disabled={disabled}
        aria-pressed={listening}
      >
        {listening ? "● Stop" : "🎤 Speak"}
      </button>
      {error && <p className="error small-text">{error}</p>}
    </div>
  );
}
