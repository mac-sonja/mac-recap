import { frame, project, radii, triangleAffine, type Framing, type Mat3, type MockupSpec, type Point } from "./geometry";

/** Loads an image; `crossOrigin` so a canvas it is drawn on can still be saved. */
export function loadImage(src: string, crossOrigin: boolean): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (crossOrigin) img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load ${src}`));
    img.src = src;
  });
}

/** Cells of the flat screen the warp is cut into: small enough that the affine pieces read as one perspective. */
const COLS = 12;
const ROWS = 24;
/** A `blankScreen` mockup's screen under the media: the `--color-mockup-screen` token's white. */
const BLANK_SCREEN = "#ffffff";
/** The flat screen is drawn at this multiple of its size before the warp, so the media stays sharp. */
const SUPERSAMPLE = 2;

/**
 * The mockup as a PNG at the photo's size: the photo, the media warped into the screen (cut
 * into small triangles, each an affine piece of the perspective), then the frame (fingers,
 * camera pill, bezel) on top. Rejects if the media's server doesn't allow it on a canvas.
 */
export async function exportMockup(opts: {
  spec: MockupSpec;
  toPhoto: Mat3;
  photo: HTMLImageElement;
  frameImage: HTMLImageElement;
  media: CanvasImageSource;
  mediaSize: { width: number; height: number };
  framing: Framing;
}): Promise<Blob> {
  const { spec, toPhoto, photo, frameImage, media, mediaSize, framing } = opts;
  const { width: W, height: H } = spec.screen;

  const flat = document.createElement("canvas");
  flat.width = W * SUPERSAMPLE;
  flat.height = H * SUPERSAMPLE;
  const f = flat.getContext("2d");
  if (f === null) throw new Error("No 2D canvas.");
  f.scale(SUPERSAMPLE, SUPERSAMPLE);
  f.beginPath();
  f.roundRect(0, 0, W, H, radii(spec));
  f.clip();
  // Under a media with transparency, the photo's sample screen would show through.
  if (spec.blankScreen === true) {
    f.fillStyle = BLANK_SCREEN;
    f.fillRect(0, 0, W, H);
  }
  const box = frame(mediaSize, spec.screen, framing);
  f.drawImage(media, box.left, box.top, box.width, box.height);

  const out = document.createElement("canvas");
  out.width = spec.image.width;
  out.height = spec.image.height;
  const ctx = out.getContext("2d");
  if (ctx === null) throw new Error("No 2D canvas.");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(photo, 0, 0, out.width, out.height);

  const cw = W / COLS;
  const ch = H / ROWS;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const s: Point[] = [
        [c * cw, r * ch],
        [(c + 1) * cw, r * ch],
        [(c + 1) * cw, (r + 1) * ch],
        [c * cw, (r + 1) * ch],
      ];
      const d = s.map(([x, y]) => project(toPhoto, x, y));
      for (const [i, j, k] of [
        [0, 1, 2],
        [0, 2, 3],
      ] as const) {
        drawTriangle(ctx, flat, [s[i]!, s[j]!, s[k]!], [d[i]!, d[j]!, d[k]!]);
      }
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(frameImage, 0, 0, out.width, out.height);

  return new Promise((resolve, reject) => {
    // Throws (SecurityError) on a canvas a cross-origin media tainted.
    try {
      out.toBlob((blob) => (blob === null ? reject(new Error("No PNG.")) : resolve(blob)), "image/png");
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

/** One triangle of the flat screen (`from`, in screen pixels) drawn onto `to` in the photo; the clip is grown half a pixel so no seam shows. */
function drawTriangle(ctx: CanvasRenderingContext2D, flat: HTMLCanvasElement, from: readonly [Point, Point, Point], to: readonly [Point, Point, Point]) {
  const cx = (to[0][0] + to[1][0] + to[2][0]) / 3;
  const cy = (to[0][1] + to[1][1] + to[2][1]) / 3;
  const grow = (p: Point): Point => {
    const dx = p[0] - cx;
    const dy = p[1] - cy;
    const len = Math.hypot(dx, dy) || 1;
    return [p[0] + (dx / len) * 0.6, p[1] + (dy / len) * 0.6];
  };
  const g = to.map(grow);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.beginPath();
  ctx.moveTo(g[0]![0], g[0]![1]);
  ctx.lineTo(g[1]![0], g[1]![1]);
  ctx.lineTo(g[2]![0], g[2]![1]);
  ctx.closePath();
  ctx.clip();
  ctx.setTransform(...triangleAffine(from, to));
  // Only the cell's part of the flat screen (with a margin), in screen pixels.
  const xs = from.map((p) => p[0]);
  const ys = from.map((p) => p[1]);
  const x0 = Math.max(0, Math.min(...xs) - 2);
  const y0 = Math.max(0, Math.min(...ys) - 2);
  const x1 = Math.min(flat.width / SUPERSAMPLE, Math.max(...xs) + 2);
  const y1 = Math.min(flat.height / SUPERSAMPLE, Math.max(...ys) + 2);
  ctx.drawImage(flat, x0 * SUPERSAMPLE, y0 * SUPERSAMPLE, (x1 - x0) * SUPERSAMPLE, (y1 - y0) * SUPERSAMPLE, x0, y0, x1 - x0, y1 - y0);
  ctx.restore();
}
