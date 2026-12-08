import { useRef, useState } from "react";
import { useNavigate } from "react-router";

type Idea = { title: string; hook: string; summary: string };

export function FormPage() {
  const navigate = useNavigate();
  const [description, setDescription] = useState("");
  const [language, setLanguage] = useState<"de" | "en">("de");
  const [clip, setClip] = useState<File | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [ideasLoading, setIdeasLoading] = useState(false);
  const [ideasError, setIdeasError] = useState<string | null>(null);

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
    setSubmitting(true);
    try {
      const form = new FormData();
      form.append("description", desc);
      form.append("language", language);
      if (clip) form.append("clip", clip);
      const res = await fetch("/api/generate", { method: "POST", body: form });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      navigate(`/reel/${body.id}`);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : String(err));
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

        <div className="actions">
          <button type="submit" disabled={submitting || !description.trim()}>
            {submitting ? "Starting…" : "Generate"}
          </button>
          <button type="button" className="secondary" onClick={suggestIdeas} disabled={ideasLoading}>
            {ideasLoading ? "Thinking of ideas…" : "Suggest 3 ideas"}
          </button>
        </div>
      </form>

      {submitError && <p className="error" style={{ marginTop: 12 }}>{submitError}</p>}
      {ideasError && <p className="error" style={{ marginTop: 12 }}>{ideasError}</p>}

      {ideas.length > 0 && (
        <section className="ideas" style={{ opacity: ideasLoading ? 0.5 : 1 }}>
          {ideas.map((idea, i) => (
            <article key={`${i}-${idea.title}`} className="idea">
              <h3>{idea.title}</h3>
              <p className="idea-hook">“{idea.hook}”</p>
              <p className="idea-summary">{idea.summary}</p>
              <button type="button" onClick={() => makeReel(idea)} disabled={submitting}>
                Make this reel
              </button>
            </article>
          ))}
        </section>
      )}
    </main>
  );
}
