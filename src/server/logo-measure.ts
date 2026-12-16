// The web app's only way into the logo measuring entry (AD-10 amended, owner 2026-12-16):
// on Vercel there is no always-on worker, so a client logo is measured with sharp in the
// request that confirms it, once. Only the case-study logo entry is reached from here.
import type { LogoContentType } from "@/modules/case-study";
import { log } from "@/shared/log";
import type { LogoFit } from "@/shared/logo-fit";

/**
 * Measures a confirmed logo's drawing; `null` when it can't be measured (the logo then
 * shows as it always did). Never throws. sharp is loaded on the first call only, so
 * pages and actions never load it just by importing this file.
 */
export async function measureLogo(bytes: Uint8Array, contentType: LogoContentType): Promise<LogoFit | null> {
  try {
    const entry = await import("@/modules/case-study/logo-measure");
    return await entry.measureLogo(bytes, contentType);
  } catch (error) {
    log.warn(`logo measure failed: ${(error as Error | null)?.name ?? "unknown"}`);
    return null;
  }
}
