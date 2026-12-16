import { OPTICAL_MAX, OPTICAL_MIN, type LogoFit } from "@/shared/logo-fit";

/** The analysis copy's longest side, in pixels (the measure never needs more). */
export const LOGO_PROBE_PX = 600;
/** A pixel counts as drawing above this "ink" value (0–1). */
const INK_THRESHOLD = 0.04;
/** The "ink" density of an average text logo: at this density `optical` is 1. */
const REFERENCE_DENSITY = 0.35;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * Measures a logo's drawing on an RGBA copy of it (`width × height`, 4 bytes a pixel),
 * or `null` when nothing stands out (empty, or no contrast with the background).
 *
 * A pixel's ink `v`: when no pixel is see-through (alpha > 250 everywhere: a JPEG, or a PNG
 * with a full background) `v` is the largest RGB distance from the top-left pixel's colour
 * / 255; otherwise `v` is alpha / 255, so a transparent logo cut tight to its drawing (ink
 * in the corner) is never mistaken for a background. Pixels with `v` above 0.04 make the drawing's box, widened by 1 px
 * a side for antialiasing; the sum of `v` is the ink. `optical` =
 * clamp((0.35 / (ink / box area)) ^ 0.25, 0.85, 1.15): a dense logo looks bigger at the
 * same area, so it is made a little smaller, and a thin one a little larger.
 */
export function measureLogoPixels(rgba: ArrayLike<number>, width: number, height: number): (LogoFit & { opaqueBackground: boolean }) | null {
  if (width < 1 || height < 1 || rgba.length < width * height * 4) return null;
  let opaqueBackground = true;
  for (let i = 3; i < width * height * 4; i += 4) {
    if (rgba[i] <= 250) {
      opaqueBackground = false;
      break;
    }
  }
  const bg = [rgba[0], rgba[1], rgba[2]];

  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  let ink = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const v = opaqueBackground
        ? Math.max(Math.abs(rgba[i] - bg[0]), Math.abs(rgba[i + 1] - bg[1]), Math.abs(rgba[i + 2] - bg[2])) / 255
        : rgba[i + 3] / 255;
      if (v > INK_THRESHOLD) {
        ink += v;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;

  x0 = Math.max(0, x0 - 1);
  y0 = Math.max(0, y0 - 1);
  x1 = Math.min(width - 1, x1 + 1);
  y1 = Math.min(height - 1, y1 + 1);
  const bw = x1 - x0 + 1;
  const bh = y1 - y0 + 1;
  const optical = clamp((REFERENCE_DENSITY / (ink / (bw * bh))) ** 0.25, OPTICAL_MIN, OPTICAL_MAX);
  return {
    ratio: bw / bh,
    optical,
    crop: { x: x0 / width, y: y0 / height, w: bw / width, h: bh / height },
    opaqueBackground,
  };
}
