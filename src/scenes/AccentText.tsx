import type React from "react";
import type { Theme } from "./theme";

const clean = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Text with the accent word on a marker (see Theme.markBg). Only the first match is marked. */
export const AccentText: React.FC<{ text: string; accent?: string | null; theme: Theme; style?: React.CSSProperties }> = ({
  text,
  accent,
  theme,
  style,
}) => {
  const target = accent ? clean(accent) : "";
  let marked = false;
  const words = text.split(/(\s+)/);
  return (
    <span style={style}>
      {words.map((w, i) => {
        if (!target || marked || /^\s+$/.test(w) || clean(w) !== target) return <span key={i}>{w}</span>;
        marked = true;
        return (
          <span
            key={i}
            style={{
              backgroundColor: theme.markBg,
              color: theme.markFg,
              borderRadius: "0.14em",
              padding: "0 0.12em",
              margin: "0 -0.04em",
              textShadow: "none",
              boxDecorationBreak: "clone",
              WebkitBoxDecorationBreak: "clone",
            }}
          >
            {w}
          </span>
        );
      })}
    </span>
  );
};
