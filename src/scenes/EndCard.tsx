import { Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { colors, fonts, logo, type } from "../brand";
import { popSpring } from "./layout";
import type { SceneProps } from "./SceneProps";
import { END_CARD_TEXT_DE } from "./types";

/** Logo, rezumo.eu and "Kostenlos in der Beta" (or the script's translation of it). */
export const EndCard: React.FC<SceneProps> = ({ scene }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const at = (delay: number) => spring({ frame: frame - delay, fps, config: popSpring });
  const pop = (s: number) => ({
    transform: `scale(${interpolate(s, [0, 1], [0.4, 1])})`,
    opacity: interpolate(s, [0, 0.3], [0, 1], { extrapolateRight: "clamp" }),
  });

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 44, fontFamily: fonts.family }}>
      <Img src={staticFile(logo.src)} style={{ width: logo.endCardWidth, height: "auto", ...pop(at(2)) }} />
      <div style={{ ...pop(at(8)), fontSize: 120, fontWeight: 800, letterSpacing: "-0.02em", color: colors.text }}>
        rezumo.eu
      </div>
      <div
        style={{
          ...pop(at(14)),
          fontSize: type.small.fontSize,
          fontWeight: type.small.fontWeight,
          color: colors.surface,
          backgroundColor: colors.primary,
          borderRadius: 999,
          padding: "16px 36px",
        }}
      >
        {scene.text || END_CARD_TEXT_DE}
      </div>
    </div>
  );
};
