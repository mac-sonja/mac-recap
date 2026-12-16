/**
 * A client logo's measured drawing (owner 2026-12-16, "loghi cliente bilanciati"):
 * measured once when the logo is confirmed (or by the backfill), stored on its
 * `client_logo` row, and used by the slides to give every client logo the same visual
 * weight as MAC's. The file itself is never changed: the empty margin is cut in the page.
 *
 * - `ratio`: width / height of the drawing, without its margin.
 * - `optical`: weight correction, 0.85 (compact, full) … 1.15 (thin, light).
 * - `crop`: the drawing's box as fractions (0–1) of the whole image. The same fractions
 *   hold for the stored file, for the browser's <img> and for an SVG rasterised by an export.
 */
export interface LogoFit {
  ratio: number;
  optical: number;
  crop: { x: number; y: number; w: number; h: number };
}

/** The measuring algorithm's version, stored with each measure (a later change can re-measure). */
export const LOGO_FIT_VERSION = 1;

export const OPTICAL_MIN = 0.85;
export const OPTICAL_MAX = 1.15;

const fraction = (n: number) => Number.isFinite(n) && n >= 0 && n <= 1;

/** Whether `fit` is a usable measure: positive ratio, optical in range, crop inside the image. */
export function isLogoFit(fit: LogoFit | null | undefined): fit is LogoFit {
  if (fit === null || fit === undefined) return false;
  const { ratio, optical, crop } = fit;
  return (
    Number.isFinite(ratio) &&
    ratio > 0 &&
    Number.isFinite(optical) &&
    optical >= 0.5 &&
    optical <= 2 &&
    fraction(crop.x) &&
    fraction(crop.y) &&
    fraction(crop.w) &&
    fraction(crop.h) &&
    crop.w > 0 &&
    crop.h > 0 &&
    crop.x + crop.w <= 1.000001 &&
    crop.y + crop.h <= 1.000001
  );
}

/**
 * Things to tell whoever uploads an SVG logo, read from its text: `text` (letters not
 * converted to paths: without the font the logo changes look), `raster` (it embeds a
 * raster image, so it is not fully vector). The logo is accepted either way.
 */
export type SvgLogoNote = "text" | "raster";

export function svgLogoNotes(svg: string): SvgLogoNote[] {
  const notes: SvgLogoNote[] = [];
  if (/<text[\s>]/i.test(svg)) notes.push("text");
  if (/<image[\s>]/i.test(svg)) notes.push("raster");
  return notes;
}
