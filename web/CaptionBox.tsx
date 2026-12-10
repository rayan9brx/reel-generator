import { useState } from "react";

/** The TikTok post text with a Copy button (caption, blank line, hashtags). */
export function CaptionBox({ caption, hashtags }: { caption?: string; hashtags?: string[] }) {
  const [copied, setCopied] = useState<"ok" | "failed" | null>(null);
  if (!caption && !hashtags?.length) return null;
  const text = [caption, hashtags?.join(" ")].filter(Boolean).join("\n\n");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied("ok");
    } catch {
      setCopied("failed");
    }
    setTimeout(() => setCopied(null), 2000);
  }

  return (
    <section className="panel caption-box">
      <div className="panel-head">
        <h2>TikTok caption</h2>
        <button type="button" className="secondary small" onClick={copy}>
          {copied === "ok" ? "Copied!" : copied === "failed" ? "Select and copy it by hand" : "Copy"}
        </button>
      </div>
      {caption && (
        <p className="caption-text">
          {caption} <small className="muted">({caption.length}/150)</small>
        </p>
      )}
      {hashtags && hashtags.length > 0 && (
        <p className="hashtags">
          {hashtags.map((h) => (
            <span key={h} className="hashtag">
              {h}
            </span>
          ))}
        </p>
      )}
    </section>
  );
}
