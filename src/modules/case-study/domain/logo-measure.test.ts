import { describe, expect, it } from "vitest";
import { measureLogoPixels } from "./logo-measure";

/** A transparent `w × h` RGBA image with an opaque black rectangle. */
function withRect(w: number, h: number, rect: { x: number; y: number; w: number; h: number }, alpha = 255) {
  const data = new Uint8Array(w * h * 4);
  for (let y = rect.y; y < rect.y + rect.h; y++) for (let x = rect.x; x < rect.x + rect.w; x++) data[(y * w + x) * 4 + 3] = alpha;
  return data;
}

describe("measureLogoPixels", () => {
  it("finds the drawing's box in a transparent margin, widened by 1 px a side", () => {
    const fit = measureLogoPixels(withRect(100, 100, { x: 20, y: 40, w: 60, h: 20 }), 100, 100);
    expect(fit).not.toBeNull();
    expect(fit!.crop).toEqual({ x: 0.19, y: 0.39, w: 0.62, h: 0.22 });
    expect(fit!.ratio).toBeCloseTo(62 / 22, 5);
    expect(fit!.opaqueBackground).toBe(false);
  });

  it("makes a full, dense drawing smaller (optical 0.85 at most) and a sparse one larger (1.15 at most)", () => {
    const dense = measureLogoPixels(withRect(52, 52, { x: 1, y: 1, w: 50, h: 50 }), 52, 52)!;
    expect(dense.optical).toBeCloseTo(0.85, 5);
    const sparse = new Uint8Array(100 * 100 * 4);
    sparse[3] = 255; // top-left corner
    sparse[(99 * 100 + 99) * 4 + 3] = 255; // bottom-right corner: a huge box, almost no ink
    expect(measureLogoPixels(sparse, 100, 100)!.optical).toBeCloseTo(1.15, 5);
  });

  it("reads a transparent logo cut tight to its drawing by alpha, ink in the corner included", () => {
    const data = withRect(30, 10, { x: 0, y: 0, w: 30, h: 5 });
    const fit = measureLogoPixels(data, 30, 10)!;
    expect(fit.opaqueBackground).toBe(false);
    expect(fit.crop).toEqual({ x: 0, y: 0, w: 1, h: 0.6 });
  });

  it("is 1 at the reference density of 0.35", () => {
    // 35 of every 100 pixels inked, in a box filling the image.
    const data = new Uint8Array(100 * 100 * 4);
    for (let i = 0; i < 100 * 100; i++) if (i % 100 < 35 || i % 100 === 99) data[i * 4 + 3] = 255;
    const fit = measureLogoPixels(data, 100, 100)!;
    expect(fit.optical).toBeCloseTo((0.35 / 0.36) ** 0.25, 3);
  });

  it("measures against the corner colour when the background is opaque", () => {
    const w = 40;
    const data = new Uint8Array(w * w * 4).fill(255); // opaque white
    for (let y = 10; y < 20; y++) for (let x = 5; x < 35; x++) data.set([0, 0, 0, 255], (y * w + x) * 4);
    const fit = measureLogoPixels(data, w, w)!;
    expect(fit.opaqueBackground).toBe(true);
    expect(fit.crop).toEqual({ x: 4 / 40, y: 9 / 40, w: 32 / 40, h: 12 / 40 });
  });

  it("ignores faint pixels (alpha ≤ 4%) and returns null for an empty or flat image", () => {
    expect(measureLogoPixels(withRect(20, 20, { x: 2, y: 2, w: 5, h: 5 }, 10), 20, 20)).toBeNull();
    expect(measureLogoPixels(new Uint8Array(20 * 20 * 4), 20, 20)).toBeNull();
    expect(measureLogoPixels(new Uint8Array(20 * 20 * 4).fill(255), 20, 20)).toBeNull();
    expect(measureLogoPixels(new Uint8Array(0), 0, 0)).toBeNull();
  });
});
