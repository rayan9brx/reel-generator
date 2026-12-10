import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api, errorText } from "./http.ts";
import { ReelThumbnail } from "./ReelPreview.tsx";
import type { HistoryItem } from "./types.ts";

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

export function HistoryPage() {
  const [items, setItems] = useState<HistoryItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<HistoryItem[]>("/api/reels").then(setItems, (err) => setError(errorText(err)));
  }, []);

  return (
    <main className="wide">
      <h1>History</h1>
      {error && <p className="error">{error}</p>}
      {!items && !error && <p>Loading…</p>}
      {items?.length === 0 && (
        <p className="muted">
          No reels yet. <Link to="/">Make your first one.</Link>
        </p>
      )}
      {items && items.length > 0 && (
        <ul className="history">
          {items.map((item) => (
            <li key={item.id}>
              <Link to={`/reel/${item.id}`} className="history-card">
                <div className="thumb">
                  {item.thumbnail ? (
                    <ReelThumbnail props={item.thumbnail} />
                  ) : (
                    <span className="thumb-empty">{item.status === "working" ? "Being made…" : "No preview"}</span>
                  )}
                </div>
                <div className="history-text">
                  <strong>{item.title}</strong>
                  <span className="muted small-text">
                    {dateFormat.format(new Date(item.createdAt))} · {item.language.toUpperCase()}
                    {item.durationSec ? ` · ${Math.round(item.durationSec)}s` : ""}
                    {item.versions > 1 ? ` · ${item.versions} versions` : ""}
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
