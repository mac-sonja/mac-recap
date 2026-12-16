import type { LogoFit } from "@/shared/logo-fit";

/**
 * Balanced client logos (owner 2026-12-16): one sizing rule for the "Logos" element, shared
 * by every format, the preview and the exports.
 *
 * Every client logo gets the same visual AREA as MAC's logo, not the same box:
 *   height = base × optical ÷ √ratio      width = height × ratio
 * so a square logo is taller and a long one lower, and a dense logo (optical < 1) a little
 * smaller, a thin one a little larger.
 */

/** MAC's logo (`.mr-mac`, render/art.tsx) in --u units, and its own optical weight. */
export const MAC_LOGO = { width: 89, height: 28.914, optical: 1.04 } as const;

/** The height a square client logo with optical 1 gets: same visual area as MAC's (≈ 48.8u). */
export const CLIENT_LOGO_BASE_U = (MAC_LOGO.height * Math.sqrt(MAC_LOGO.width / MAC_LOGO.height)) / MAC_LOGO.optical;

/** A very tall logo stops here, so it never towers over the 48u divider. */
export const CLIENT_LOGO_MAX_HEIGHT_U = 64;
/** A very long logo stops at the Figma template's width limit (`.mr-clogo` max-width). */
export const CLIENT_LOGO_MAX_WIDTH_U = 180;

/** The client logo's box in --u units for a measured drawing, within both limits. */
export function clientLogoSizeU(fit: Pick<LogoFit, "ratio" | "optical">): { height: number; width: number } {
  const { ratio, optical } = fit;
  let height = (CLIENT_LOGO_BASE_U * optical) / Math.sqrt(ratio);
  let width = height * ratio;
  const shrink = Math.min(1, CLIENT_LOGO_MAX_HEIGHT_U / height, CLIENT_LOGO_MAX_WIDTH_U / width);
  height *= shrink;
  width *= shrink;
  return { height, width };
}
