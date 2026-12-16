// Logo measuring entry (owner 2026-12-16, "loghi cliente bilanciati"), with sharp. Only
// src/server/logo-measure.ts (the web app, at logo confirm) and src/worker (the backfill)
// import this file (AD-10 amended; test/web-imports.test.ts). It never reaches ffmpeg,
// Playwright or child_process.
import { rasteriseLogoForMeasure } from "@/modules/case-study/adapters/sharp/logo-raster";
import { isSvgLogoType, type LogoContentType } from "@/modules/case-study/domain/case-study";
import { measureLogoPixels } from "@/modules/case-study/domain/logo-measure";
import type { LogoFit } from "@/shared/logo-fit";
import { scanSvgBytes } from "@/shared/svg-safety";

/**
 * A logo's measured drawing from its bytes, or `null` when nothing stands out (empty, or
 * no contrast, or an SVG that fails the SVG safety scan, checked again here). Throws when
 * sharp can't read the file. An SVG is drawn as is, never changed.
 */
export async function measureLogo(bytes: Uint8Array, contentType: LogoContentType): Promise<LogoFit | null> {
  if (isSvgLogoType(contentType) && scanSvgBytes(bytes) !== "ok") return null;
  const raster = await rasteriseLogoForMeasure(bytes, contentType);
  const measured = measureLogoPixels(raster.data, raster.width, raster.height);
  if (measured === null) return null;
  const { ratio, optical, crop } = measured;
  return { ratio, optical, crop };
}
