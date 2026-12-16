import { describe, expect, it } from "vitest";
import { CLIENT_LOGO_BASE_U, CLIENT_LOGO_MAX_HEIGHT_U, CLIENT_LOGO_MAX_WIDTH_U, clientLogoSizeU } from "./logo-size";

describe("clientLogoSizeU (balanced logos)", () => {
  it("bases a square logo on MAC's visual area: ≈ 48.78u", () => {
    expect(CLIENT_LOGO_BASE_U).toBeCloseTo(48.777, 3);
    const { height, width } = clientLogoSizeU({ ratio: 1, optical: 1 });
    // Same area as MAC's logo divided by its optical weight squared.
    expect(height * width).toBeCloseTo((89 * 28.914) / 1.04 ** 2, 3);
  });

  it.each([
    ["Ali", 1.0, 0.87, 42.4],
    ["L'Espresso", 1.35, 0.9, 37.8],
    ["Helios", 2.07, 0.99, 33.6],
    ["Howay", 2.87, 1.07, 30.8],
    ["Mirple", 3.22, 1.06, 28.8],
    ["MAW", 3.25, 0.88, 23.8],
  ])("%s (ratio %s, optical %s) is %su tall", (_name, ratio, optical, expected) => {
    const { height, width } = clientLogoSizeU({ ratio, optical });
    expect(height).toBeCloseTo(expected, 0);
    expect(width).toBeCloseTo(height * ratio, 6);
  });

  it("stops a very tall logo at 64u and a very long one at 180u, keeping its proportions", () => {
    const tall = clientLogoSizeU({ ratio: 0.25, optical: 1 });
    expect(tall.height).toBe(CLIENT_LOGO_MAX_HEIGHT_U);
    expect(tall.width).toBeCloseTo(16, 6);
    const long = clientLogoSizeU({ ratio: 16, optical: 1.15 });
    expect(long.width).toBeCloseTo(CLIENT_LOGO_MAX_WIDTH_U, 6);
    expect(long.height).toBeCloseTo(180 / 16, 6);
  });
});
