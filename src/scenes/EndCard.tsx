import { Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { colors, fonts, handle, logo, type } from "../brand";
import { CONTENT_W, popSpring } from "./layout";
import type { SceneProps } from "./SceneProps";
import { END_CARD_TEXT } from "./types";

/** Logo, the account handle and "Follow for more CV tips" (in the script's language). */
export const EndCard: React.FC<SceneProps> = ({ scene, theme }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const at = (delay: number) => spring({ frame: frame - delay, fps, config: popSpring });
  const pop = (s: number) => ({
    transform: `scale(${interpolate(s, [0, 1], [0.4, 1])})`,
    opacity: interpolate(s, [0, 0.3], [0, 1], { extrapolateRight: "clamp" }),
  });

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 40,
        maxWidth: CONTENT_W,
        fontFamily: fonts.family,
        textAlign: "center",
      }}
    >
      <Img src={staticFile(logo.src)} style={{ width: logo.endCardWidth, height: "auto", ...pop(at(2)) }} />
      <div
        style={{
          ...pop(at(8)),
          fontSize: type.scene.fontSize,
          fontWeight: type.scene.fontWeight,
          lineHeight: type.scene.lineHeight,
          color: theme.fg,
          overflowWrap: "anywhere",
        }}
      >
        {handle}
      </div>
      <div
        style={{
          ...pop(at(14)),
          fontSize: type.small.fontSize,
          fontWeight: type.small.fontWeight,
          lineHeight: type.small.lineHeight,
          color: colors.onPrimary,
          backgroundColor: colors.primary,
          borderRadius: 999,
          padding: "14px 32px",
        }}
      >
        {scene.text || END_CARD_TEXT.de}
      </div>
    </div>
  );
};
