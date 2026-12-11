/**
 * The maths of the mockup generator (Beta): a flat screen (the media's space, in screen
 * pixels) is mapped onto the phone's screen in the photo by a projective transform, so a
 * media dragged in sits in the phone's perspective. Pure, so it can be tested.
 */

export type Point = readonly [number, number];
/** Top-left, top-right, bottom-right, bottom-left. */
export type Quad = readonly [Point, Point, Point, Point];
/** A 3×3 homography, row-major, with the last entry 1. */
export type Mat3 = readonly [number, number, number, number, number, number, number, number, number];

/** A mockup photo: its size, the flat screen's size and corner radius, and where the screen's corners fall in the photo. */
export interface MockupSpec {
  image: { width: number; height: number };
  /** `radius` rounds the top corners, and the bottom ones too unless `bottomRadius` says otherwise (a laptop's are square). */
  screen: { width: number; height: number; radius: number; bottomRadius?: number };
  corners: readonly (readonly number[])[];
  /** The photo's screen shows sample content: a blank white screen covers it, empty and under the media (so a transparent media doesn't show the sample). */
  blankScreen?: boolean;
}

/** The screen's CSS `border-radius` / canvas `roundRect` radii: top-left, top-right, bottom-right, bottom-left. */
export function radii(spec: MockupSpec): [number, number, number, number] {
  const { radius, bottomRadius = radius } = spec.screen;
  return [radius, radius, bottomRadius, bottomRadius];
}

/** The quad of a spec's screen corners. */
export function cornersOf(spec: MockupSpec): Quad {
  const [a, b, c, d] = spec.corners.map((p) => [p[0] ?? 0, p[1] ?? 0] as const);
  if (a === undefined || b === undefined || c === undefined || d === undefined) throw new Error("A mockup needs four screen corners.");
  return [a, b, c, d];
}

/** Solves `m · x = v` (Gaussian elimination with partial pivoting). */
function solve(m: number[][], v: number[]): number[] {
  const n = v.length;
  const a = m.map((row, i) => [...row, v[i] ?? 0]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(a[r]![col]!) > Math.abs(a[pivot]![col]!)) pivot = r;
    [a[col], a[pivot]] = [a[pivot]!, a[col]!];
    const p = a[col]![col]!;
    if (Math.abs(p) < 1e-12) throw new Error("Degenerate quad.");
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = a[r]![col]! / p;
      for (let c = col; c <= n; c++) a[r]![c]! -= f * a[col]![c]!;
    }
  }
  return a.map((row, i) => row[n]! / row[i]!);
}

/** The homography taking each corner of `from` to the matching corner of `to`. */
export function homography(from: Quad, to: Quad): Mat3 {
  const m: number[][] = [];
  const v: number[] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i]!;
    const [u, w] = to[i]!;
    m.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    v.push(u);
    m.push([0, 0, 0, x, y, 1, -w * x, -w * y]);
    v.push(w);
  }
  const [a, b, c, d, e, f, g, h] = solve(m, v) as [number, number, number, number, number, number, number, number];
  return [a, b, c, d, e, f, g, h, 1];
}

/** Where `h` takes the point (x, y). */
export function project(h: Mat3, x: number, y: number): Point {
  const z = h[6] * x + h[7] * y + h[8];
  return [(h[0] * x + h[1] * y + h[2]) / z, (h[3] * x + h[4] * y + h[5]) / z];
}

/** The inverse homography, normalised so its last entry is 1. */
export function invert(h: Mat3): Mat3 {
  const [a, b, c, d, e, f, g, i, j] = h;
  const A = e * j - f * i;
  const B = c * i - b * j;
  const C = b * f - c * e;
  const D = f * g - d * j;
  const E = a * j - c * g;
  const F = c * d - a * f;
  const G = d * i - e * g;
  const H = b * g - a * i;
  const I = a * e - b * d;
  return [A / I, B / I, C / I, D / I, E / I, F / I, G / I, H / I, 1];
}

/** The CSS `matrix3d()` drawing an element of the flat screen's size where `h` puts it (with `transform-origin: 0 0`). */
export function matrix3d(h: Mat3): string {
  const [a, b, c, d, e, f, g, i, j] = h;
  return `matrix3d(${[a, d, 0, g, b, e, 0, i, 0, 0, 1, 0, c, f, 0, j].map((n) => +n.toFixed(10)).join(",")})`;
}

/** How a media sits in the screen: zoom (1 = just covers it) and offset of its centre from the screen's, in screen pixels. */
export interface Framing {
  zoom: number;
  x: number;
  y: number;
}

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 3;

/**
 * The media's box in the screen (cover, then zoomed and moved), with the offset held so the
 * media always covers the whole screen; `framing` is that held framing.
 */
export function frame(
  media: { width: number; height: number },
  screen: { width: number; height: number },
  framing: Framing,
): { left: number; top: number; width: number; height: number; framing: Framing } {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, framing.zoom));
  const scale = Math.max(screen.width / media.width, screen.height / media.height) * zoom;
  const width = media.width * scale;
  const height = media.height * scale;
  const spareX = (width - screen.width) / 2;
  const spareY = (height - screen.height) / 2;
  const x = Math.min(spareX, Math.max(-spareX, framing.x));
  const y = Math.min(spareY, Math.max(-spareY, framing.y));
  return { left: (screen.width - width) / 2 + x, top: (screen.height - height) / 2 + y, width, height, framing: { zoom, x, y } };
}

/** The 2D affine `[a, b, c, d, e, f]` (canvas `setTransform` order) taking triangle `from` onto triangle `to`. */
export function triangleAffine(from: readonly [Point, Point, Point], to: readonly [Point, Point, Point]): [number, number, number, number, number, number] {
  const [[x0, y0], [x1, y1], [x2, y2]] = from;
  const [[u0, v0], [u1, v1], [u2, v2]] = to;
  const det = x0 * (y1 - y2) + x1 * (y2 - y0) + x2 * (y0 - y1);
  const a = (u0 * (y1 - y2) + u1 * (y2 - y0) + u2 * (y0 - y1)) / det;
  const c = (u0 * (x2 - x1) + u1 * (x0 - x2) + u2 * (x1 - x0)) / det;
  const e = (u0 * (x1 * y2 - x2 * y1) + u1 * (x2 * y0 - x0 * y2) + u2 * (x0 * y1 - x1 * y0)) / det;
  const b = (v0 * (y1 - y2) + v1 * (y2 - y0) + v2 * (y0 - y1)) / det;
  const d = (v0 * (x2 - x1) + v1 * (x0 - x2) + v2 * (x1 - x0)) / det;
  const f = (v0 * (x1 * y2 - x2 * y1) + v1 * (x2 * y0 - x0 * y2) + v2 * (x0 * y1 - x1 * y0)) / det;
  return [a, b, c, d, e, f];
}
