import { readFileSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { measureLogo } from "@/modules/case-study/logo-measure";

/**
 * MAC's logo as the slides draw it: its paths read from the template's source
 * (render/art.tsx; the rendering module's internals are not importable from here).
 */
function macLogoSvg(): string {
  const source = readFileSync(new URL("../../../rendering/templates/mac-case/v1/render/art.tsx", import.meta.url), "utf8");
  const block = source.slice(source.indexOf("MAC_PATHS"), source.indexOf("];", source.indexOf("MAC_PATHS")));
  const paths = [...block.matchAll(/"(M[^"]+)"/g)].map((m) => `<path d="${m[1]}" fill="#012234"/>`);
  if (paths.length === 0) throw new Error("MAC_PATHS not found in art.tsx");
  return `<svg viewBox="0 0 89.0017 28.9145" fill="none" xmlns="http://www.w3.org/2000/svg">${paths.join("")}</svg>`;
}

/** A transparent PNG `w × h` with a black rectangle. */
async function png(w: number, h: number, rect: { x: number; y: number; w: number; h: number }) {
  const box = await sharp({ create: { width: rect.w, height: rect.h, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 1 } } }).png().toBuffer();
  return new Uint8Array(
    await sharp({ create: { width: w, height: h, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: box, left: rect.x, top: rect.y }])
      .png()
      .toBuffer(),
  );
}

const svg = (text: string) => new TextEncoder().encode(text);
const NS = 'xmlns="http://www.w3.org/2000/svg"';

/** Within 2.5% of the image: the 600 px analysis copy, its resampling and the 1 px antialiasing border. */
function expectCrop(actual: { x: number; y: number; w: number; h: number }, expected: { x: number; y: number; w: number; h: number }) {
  for (const key of ["x", "y", "w", "h"] as const) expect(Math.abs(actual[key] - expected[key]), `${key}: ${actual[key]}`).toBeLessThanOrEqual(0.025);
}

describe("measureLogo, with the sharp analysis copy (real sharp)", () => {
  it("a square PNG with a wide margin: the drawing's box and its ratio", async () => {
    const fit = await measureLogo(await png(1000, 1000, { x: 300, y: 400, w: 400, h: 200 }), "image/png");
    expect(fit).not.toBeNull();
    expect(fit!.ratio).toBeCloseTo(2, 1);
    expectCrop(fit!.crop, { x: 0.3, y: 0.4, w: 0.4, h: 0.2 });
    // A full rectangle is as dense as a logo gets.
    expect(fit!.optical).toBeCloseTo(0.85, 2);
  });

  it("a horizontal PNG", async () => {
    const fit = await measureLogo(await png(1200, 400, { x: 100, y: 100, w: 1000, h: 200 }), "image/png");
    expect(fit!.ratio).toBeCloseTo(5, 0);
    expectCrop(fit!.crop, { x: 100 / 1200, y: 0.25, w: 1000 / 1200, h: 0.5 });
  });

  it("a JPEG on a white background: measured against the background colour", async () => {
    const box = await sharp({ create: { width: 300, height: 100, channels: 3, background: "#000" } }).png().toBuffer();
    const jpeg = await sharp({ create: { width: 600, height: 600, channels: 3, background: "#fff" } })
      .composite([{ input: box, left: 150, top: 250 }])
      .jpeg({ quality: 95 })
      .toBuffer();
    const fit = await measureLogo(new Uint8Array(jpeg), "image/jpeg");
    expect(fit!.ratio).toBeCloseTo(3, 0);
    expectCrop(fit!.crop, { x: 0.25, y: 250 / 600, w: 0.5, h: 100 / 600 });
  });

  it("an SVG without a viewBox stays as is and is measured on its width and height", async () => {
    const fit = await measureLogo(svg(`<svg ${NS} width="200" height="100"><rect x="50" y="25" width="100" height="50"/></svg>`), "image/svg+xml");
    expect(fit!.ratio).toBeCloseTo(2, 1);
    expectCrop(fit!.crop, { x: 0.25, y: 0.25, w: 0.5, h: 0.5 });
  });

  it("an SVG whose width and height differ from its viewBox: the drawing is centred, as <img> draws it", async () => {
    const fit = await measureLogo(svg(`<svg ${NS} width="200" height="200" viewBox="0 0 100 50"><rect width="100" height="50"/></svg>`), "image/svg+xml");
    expect(fit!.ratio).toBeCloseTo(2, 1);
    expectCrop(fit!.crop, { x: 0, y: 0.25, w: 1, h: 0.5 });
  });

  it("an SVG with a white background rectangle: the drawing inside it", async () => {
    const fit = await measureLogo(
      svg(`<svg ${NS} viewBox="0 0 100 100"><rect width="100" height="100" fill="#fff"/><rect x="10" y="40" width="80" height="20" fill="#123"/></svg>`),
      "image/svg+xml",
    );
    expect(fit!.ratio).toBeCloseTo(4, 0);
    expectCrop(fit!.crop, { x: 0.1, y: 0.4, w: 0.8, h: 0.2 });
  });

  it("an unsafe SVG is never drawn, and an empty one has no measure", async () => {
    expect(await measureLogo(svg(`<svg ${NS} viewBox="0 0 10 10" onload="alert(1)"><rect width="5" height="5"/></svg>`), "image/svg+xml")).toBeNull();
    expect(await measureLogo(svg(`<svg ${NS} viewBox="0 0 10 10"></svg>`), "image/svg+xml")).toBeNull();
  });

  it("throws on a file sharp can't read (the web entry turns that into no measure)", async () => {
    await expect(measureLogo(new TextEncoder().encode("not an image"), "image/png")).rejects.toThrow();
  });

  it("MAC's own logo measures as the sizing rule assumes: ratio ≈ 3.08, optical ≈ 1.04", async () => {
    const fit = await measureLogo(svg(macLogoSvg()), "image/svg+xml");
    expect(fit!.ratio).toBeCloseTo(89 / 28.914, 1);
    expect(Math.abs(fit!.optical - 1.04)).toBeLessThanOrEqual(0.02);
  });
});
