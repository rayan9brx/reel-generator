// What the API returns (see server/index.ts).
import type { ReelProps } from "../src/Reel.tsx";
import type { Scene } from "../src/scenes/types.ts";

export type { ReelProps, Scene };

export type RenderState = {
  status: "idle" | "queued" | "rendering" | "done" | "error";
  progress: number;
  error?: string;
  videoUrl?: string;
};

export type Version = {
  id: string;
  version: number;
  createdAt: string;
  status: "queued" | "scripting" | "voicing" | "ready" | "error";
  error?: string;
  script?: {
    hook: string;
    lines: string[];
    durationSec: number;
    scenes: Scene[];
    caption?: string;
    hashtags?: string[];
  };
  props?: ReelProps;
  render: RenderState;
  instruction?: string;
  note?: string;
};

export type Reel = {
  id: string;
  language: "de" | "en";
  createdAt: string;
  title: string;
  voiceEnabled: boolean;
  versions: Version[];
};

export type HistoryItem = {
  id: string;
  title: string;
  createdAt: string;
  language: "de" | "en";
  versions: number;
  status: "ready" | "working" | "error";
  thumbnail: ReelProps | null;
  durationSec: number | null;
};

export const inProgress = (v: Version) => v.status !== "ready" && v.status !== "error";
export const rendering = (v: Version) => v.render.status === "queued" || v.render.status === "rendering";
