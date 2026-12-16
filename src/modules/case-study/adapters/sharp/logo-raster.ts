import sharp from "sharp";
import { LOGO_PROBE_PX } from "@/modules/case-study/domain/logo-measure";
import { isSvgLogoType, type LogoContentType } from "@/modules/case-study/domain/case-study";

/** An RGBA copy of a logo for measuring: never shown, never stored. */
export interface LogoRaster {
  data: Uint8Array;
  width: number;
  height: number;
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * A logo's analysis copy, longest side about `LOGO_PROBE_PX`, with an alpha channel. An
 * SVG is drawn from the buffer with no base URL (it loads nothing), at the density that
 * makes its longest side 600 px; a PNG, JPEG or WebP is shrunk, never enlarged. Throws
 * when sharp can't read the file: the caller treats that as "not measured".
 */
export async function rasteriseLogoForMeasure(bytes: Uint8Array, contentType: LogoContentType): Promise<LogoRaster> {
  const input = Buffer.from(bytes);
  const options = { limitInputPixels: 64_000_000 };
  const meta = await sharp(input, options).metadata();
  // EXIF orientations 5–8 swap the sides, as the browser shows them.
  const swapped = (meta.orientation ?? 1) >= 5;
  const w = (swapped ? meta.height : meta.width) ?? 0;
  const h = (swapped ? meta.width : meta.height) ?? 0;
  if (w < 1 || h < 1) throw new Error("logo has no readable size");
  const k = LOGO_PROBE_PX / Math.max(w, h);
  const probe = isSvgLogoType(contentType)
    ? sharp(input, { ...options, density: clamp(72 * k, 1, 2400) })
    : sharp(input, options)
        .rotate()
        .resize({ width: Math.max(1, Math.round(w * Math.min(1, k))), withoutEnlargement: true });
  const { data, info } = await probe.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength), width: info.width, height: info.height };
}
