export type ReelScript = {
  id: string;
  hook: string;
  lines: string[];
  /**
   * Path relative to /public (e.g. "clips/06.mp4") or an http(s) URL.
   * Leave empty/null to use the animated gradient background instead.
   */
  screenClip?: string | null;
  durationSec: number;
};
