// Text measuring for fitting big type into the frame, with the real font when a browser is there.
import { fonts } from "../brand";

let ctx: CanvasRenderingContext2D | null | undefined;

export function textWidth(text: string, fontSize: number, weight: number): number {
  if (ctx === undefined) ctx = typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : null;
  if (!ctx) return text.length * fontSize * 0.62;
  ctx.font = `${weight} ${fontSize}px ${fonts.family}`;
  return ctx.measureText(text).width;
}

/** Largest size from max down to min (step 2) at which every line fits in width. */
export function fitLines(lines: string[], width: number, max: number, min: number, weight: number): number {
  for (let size = max; size > min; size -= 2) {
    if (lines.every((l) => textWidth(l, size, weight) <= width * 0.97)) return size;
  }
  return min;
}
