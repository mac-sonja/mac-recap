import { describe, expect, it } from "vitest";
import { isLogoFit, svgLogoNotes } from "./logo-fit";

describe("isLogoFit", () => {
  const fit = { ratio: 1.5, optical: 1, crop: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 } };
  it("accepts a usable measure and refuses anything off", () => {
    expect(isLogoFit(fit)).toBe(true);
    expect(isLogoFit(null)).toBe(false);
    expect(isLogoFit(undefined)).toBe(false);
    expect(isLogoFit({ ...fit, ratio: 0 })).toBe(false);
    expect(isLogoFit({ ...fit, ratio: Number.NaN })).toBe(false);
    expect(isLogoFit({ ...fit, optical: 3 })).toBe(false);
    expect(isLogoFit({ ...fit, crop: { ...fit.crop, w: 0 } })).toBe(false);
    expect(isLogoFit({ ...fit, crop: { ...fit.crop, x: 0.5 } })).toBe(false);
  });
});

describe("svgLogoNotes", () => {
  it("notes live text and embedded raster images", () => {
    expect(svgLogoNotes('<svg><text x="0">MAC</text></svg>')).toEqual(["text"]);
    expect(svgLogoNotes('<svg><image href="data:image/png;base64,AA"/></svg>')).toEqual(["raster"]);
    expect(svgLogoNotes('<svg><path d="M0 0"/></svg>')).toEqual([]);
  });
});
