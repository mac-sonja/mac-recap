import { describe, expect, it } from "vitest";
import { cornersOf, frame, homography, invert, matrix3d, project, triangleAffine, type Quad } from "./geometry";
import spec from "./hand-phone.json";
import { MOCKUP_IDS, MOCKUPS } from "./mockups";

const SCREEN: Quad = [
  [0, 0],
  [spec.screen.width, 0],
  [spec.screen.width, spec.screen.height],
  [0, spec.screen.height],
];

describe("mockup geometry", () => {
  const corners = cornersOf(spec);
  const h = homography(SCREEN, corners);

  it("takes each corner of the flat screen to the phone's screen corner", () => {
    SCREEN.forEach(([x, y], i) => {
      const [u, v] = project(h, x, y);
      expect(u).toBeCloseTo(corners[i]![0], 6);
      expect(v).toBeCloseTo(corners[i]![1], 6);
    });
  });

  it("inverts: photo → screen → photo is the identity", () => {
    const back = invert(h);
    const [x, y] = project(back, 800, 500);
    const [u, v] = project(h, x, y);
    expect(u).toBeCloseTo(800, 6);
    expect(v).toBeCloseTo(500, 6);
  });

  it("writes a CSS matrix3d with the homography's perspective terms", () => {
    expect(matrix3d(homography(SCREEN, SCREEN))).toBe("matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1)");
  });

  it("covers the screen at zoom 1 and holds the media over it when moved too far", () => {
    const wide = { width: 1600, height: 900 };
    const box = frame(wide, spec.screen, { zoom: 1, x: 0, y: 0 });
    expect(box.height).toBeCloseTo(spec.screen.height);
    expect(box.width).toBeGreaterThan(spec.screen.width);
    const far = frame(wide, spec.screen, { zoom: 1, x: 10_000, y: 50 });
    expect(far.left).toBeCloseTo(0);
    expect(far.top).toBeCloseTo(0);
    expect(far.framing.y).toBe(0);
    expect(frame(wide, spec.screen, { zoom: 9, x: 0, y: 0 }).framing.zoom).toBe(3);
  });

  it("finds the affine taking one triangle onto another", () => {
    const [a, b, c, d, e, f] = triangleAffine(
      [
        [0, 0],
        [1, 0],
        [0, 1],
      ],
      [
        [10, 20],
        [12, 20],
        [10, 23],
      ],
    );
    expect([a, b, c, d, e, f].map((n) => +n.toFixed(6))).toEqual([2, 0, 0, 3, 10, 20]);
  });

  it.each(MOCKUP_IDS)("%s: the screen's corners land on the measured ones, inside the photo", (id) => {
    const m = MOCKUPS[id];
    const { width: w, height: h } = m.spec.screen;
    const measured = cornersOf(m.spec);
    [
      [0, 0],
      [w, 0],
      [w, h],
      [0, h],
    ].forEach(([x, y], i) => {
      const [u, v] = project(m.toPhoto, x!, y!);
      expect(u).toBeCloseTo(measured[i]![0], 6);
      expect(v).toBeCloseTo(measured[i]![1], 6);
      expect(u).toBeGreaterThan(0);
      expect(v).toBeLessThan(m.spec.image.height);
    });
  });
});
