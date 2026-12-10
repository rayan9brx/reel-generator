import { MAX_WORDS, splitWords } from "../src/scenes/types.ts";
import type { Scene } from "./types.ts";

const VISUAL_NAME: Record<Scene["visual"], string> = {
  bigText: "Big text",
  card: "Card",
  keywords: "Keywords",
  score: "Score",
  beforeAfter: "Before / after",
  list: "List",
  endCard: "End card",
};

type Props = {
  scenes: Scene[];
  /** The scenes of the version being edited, to mark what changed. */
  original: Scene[];
  onChange: (scenes: Scene[]) => void;
  disabled?: boolean;
};

/** Every scene with its words as fields. Changes go straight to the preview through onChange. */
export function SceneEditor({ scenes, original, onChange, disabled }: Props) {
  const update = (i: number, patch: Partial<Scene>) => onChange(scenes.map((s, j) => (j === i ? { ...s, ...patch } : s)));

  return (
    <ol className="scene-list">
      {scenes.map((s, i) => {
        const before = original[i];
        const spokenChanged = before && before.spoken.trim() !== s.spoken.trim();
        return (
          <li key={i} className="scene-item">
            <div className="scene-head">
              <span className="scene-num">{i + 1}</span>
              <span className="scene-visual">{i === 0 ? "Hook · " : ""}{VISUAL_NAME[s.visual]}</span>
            </div>

            <OnScreen scene={s} onPatch={(p) => update(i, p)} disabled={disabled} />

            <label className="field">
              <span>
                Voice says {spokenChanged && <small className="changed">changed: new voice on Apply</small>}
              </span>
              <input value={s.spoken} onChange={(e) => update(i, { spoken: e.target.value })} disabled={disabled} maxLength={400} />
            </label>
          </li>
        );
      })}
    </ol>
  );
}

/** The on-screen fields of one scene; which ones depends on its visual. */
function OnScreen({ scene: s, onPatch, disabled }: { scene: Scene; onPatch: (p: Partial<Scene>) => void; disabled?: boolean }) {
  switch (s.visual) {
    case "endCard":
      return <p className="muted small-text">On screen: “{s.text}” (fixed text)</p>;
    case "keywords":
      return (
        <div className="field">
          <span>Keywords (green = in the CV, red = missing)</span>
          <div className="chip-fields">
            {(s.chips ?? []).map((c, j) => (
              <input
                key={j}
                className={c.found ? "chip found" : "chip missing"}
                value={c.word}
                disabled={disabled}
                maxLength={60}
                onChange={(e) => onPatch({ chips: (s.chips ?? []).map((x, k) => (k === j ? { ...x, word: e.target.value } : x)) })}
              />
            ))}
          </div>
        </div>
      );
    case "beforeAfter":
      return (
        <div className="field-row">
          <WordsField label="Before" value={s.before ?? ""} onChange={(v) => onPatch({ before: v })} disabled={disabled} />
          <WordsField label="After" value={s.after ?? ""} onChange={(v) => onPatch({ after: v })} disabled={disabled} />
        </div>
      );
    case "list":
      return (
        <div className="field-row">
          {(s.rows ?? []).map((r, j) => (
            <WordsField
              key={j}
              label={`Row ${j + 1}`}
              max={2}
              value={r}
              disabled={disabled}
              onChange={(v) => onPatch({ rows: (s.rows ?? []).map((x, k) => (k === j ? v : x)) })}
            />
          ))}
        </div>
      );
    case "score":
      return (
        <div className="field-row">
          <WordsField label="Label" value={s.text} max={MAX_WORDS - 1} onChange={(v) => onPatch({ text: v })} disabled={disabled} />
          <label className="field narrow">
            <span>Score</span>
            <input
              type="number"
              min={0}
              max={100}
              value={s.score ?? 0}
              disabled={disabled}
              onChange={(e) => onPatch({ score: Number(e.target.value) })}
            />
          </label>
        </div>
      );
    default:
      return <WordsField label="On screen" value={s.text} onChange={(v) => onPatch({ text: v })} disabled={disabled} />;
  }
}

/** A text field with a word counter; the reel shows at most `max` words of it. */
function WordsField({
  label,
  value,
  onChange,
  max = MAX_WORDS,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  max?: number;
  disabled?: boolean;
}) {
  const n = splitWords(value).length;
  return (
    <label className="field">
      <span>
        {label}{" "}
        <small className={n > max ? "over" : "muted"}>
          {n}/{max} words{n > max ? ": only the first " + max + " are shown" : ""}
        </small>
      </span>
      <input value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} maxLength={200} />
    </label>
  );
}
