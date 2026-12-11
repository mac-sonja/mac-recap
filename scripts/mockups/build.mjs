/* global URL, Buffer, console */
// Builds each mockup's two layers from its source photo (mockup generator, Beta):
//   public/mockups/<id>.webp        the photo as it is (shown while the screen is empty);
//   public/mockups/<id>-frame.webp  the photo with the screen cut out, drawn over the media. What
//                                   stays on top: pixels much darker than the screen (`keepDark`:
//                                   fingers, the camera pill) and the camera notch (`notch`).
// Corners, sizes and those rules live in src/app/(wizard)/_components/configurator/mockup/<id>.json.
// Run: node scripts/mockups/build.mjs
import { readFileSync } from "node:fs";
import sharp from "sharp";

const MOCKUPS = [
  { id: "hand-phone", source: "hand-phone-source.png" },
  { id: "laptop", source: "laptop-source.webp" },
];

/** The homography taking `from`'s corners to `to`'s (as geometry.ts). */
function homography(from, to) {
  const m = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i];
    const [u, w] = to[i];
    m.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    m.push([0, 0, 0, x, y, 1, -w * x, -w * y, w]);
  }
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    [m[c], m[p]] = [m[p], m[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = m[r][c] / m[c][c];
      for (let k = c; k < 9; k++) m[r][k] -= f * m[c][k];
    }
  }
  return [...m.map((row, i) => row[8] / row[i]), 1];
}
const project = (h, x, y) => {
  const z = h[6] * x + h[7] * y + h[8];
  return [(h[0] * x + h[1] * y + h[2]) / z, (h[3] * x + h[4] * y + h[5]) / z];
};
/** Is (x, y) inside the w×h rectangle at (left, top) with corner radius r? */
function inRoundRect(x, y, left, top, w, h, r, bottomR = r) {
  if (x < left || y < top || x > left + w || y > top + h) return false;
  // The radius of the corner nearest (x, y): the top's or the bottom's.
  const cr = y < top + h / 2 ? r : bottomR;
  const cx = Math.min(Math.max(x, left + cr), left + w - cr);
  const cy = Math.min(Math.max(y, top + cr), top + h - cr);
  return (x - cx) ** 2 + (y - cy) ** 2 <= cr * cr;
}

async function build({ id, source }) {
  const spec = JSON.parse(readFileSync(new URL(`../../src/app/(wizard)/_components/configurator/mockup/${id}.json`, import.meta.url), "utf8"));
  const sourcePath = new URL(`./${source}`, import.meta.url).pathname;
  const { width: W, height: H, radius: R } = spec.screen;
  // Photo → flat screen.
  const toScreen = homography(spec.corners, [
    [0, 0],
    [W, 0],
    [W, H],
    [0, H],
  ]);
  const notch = spec.notch;
  /** Is the flat-screen point a part of the screen the media shows through (not the notch)? */
  const open = (x, y) => {
    if (!inRoundRect(x, y, 0, 0, W, H, R, spec.screen.bottomRadius ?? R)) return false;
    // The notch: hangs from the top edge; its top corners sit in the bezel, so only the bottom ones show rounded.
    if (notch && inRoundRect(x, y, (W - notch.width) / 2, -notch.radius, notch.width, notch.height + notch.radius, notch.radius)) return false;
    return true;
  };

  const { data, info } = await sharp(sourcePath).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const IW = info.width;
  const IH = info.height;
  if (IW !== spec.image.width || IH !== spec.image.height) throw new Error(`${id}: the photo is ${IW}×${IH}, the spec says ${spec.image.width}×${spec.image.height}.`);
  const lum = (x, y) => data[(y * IW + x) * 3];

  const out = Buffer.alloc(IW * IH * 4);
  const xs = spec.corners.map((p) => p[0]);
  const ys = spec.corners.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.floor(Math.min(...xs)) - 2, Math.ceil(Math.max(...xs)) + 2, Math.floor(Math.min(...ys)) - 2, Math.ceil(Math.max(...ys)) + 2];
  const SS = 4;
  for (let y = 0; y < IH; y++) {
    // The screen's own brightness on this row, clear of fingers and the camera pill.
    const expected = spec.keepDark ? lum(spec.keepDark.sampleX, y) : 0;
    for (let x = 0; x < IW; x++) {
      const i = (y * IW + x) * 4;
      out[i] = data[(y * IW + x) * 3];
      out[i + 1] = data[(y * IW + x) * 3 + 1];
      out[i + 2] = data[(y * IW + x) * 3 + 2];
      let hole = 0;
      if (x >= x0 && x <= x1 && y >= y0 && y <= y1) {
        for (let sy = 0; sy < SS; sy++)
          for (let sx = 0; sx < SS; sx++) {
            const [u, v] = project(toScreen, x + (sx + 0.5) / SS, y + (sy + 0.5) / SS);
            if (open(u, v)) hole++;
          }
        hole /= SS * SS;
      }
      // Much darker than the screen around it: a finger or the camera pill, kept over the media.
      let keep = 0;
      if (hole > 0 && spec.keepDark && expected > spec.keepDark.minBrightness) {
        const t = (lum(x, y) / expected - 0.35) / 0.3;
        keep = 1 - Math.min(1, Math.max(0, t));
      }
      out[i + 3] = Math.round(255 * (1 - hole * (1 - keep)));
    }
  }

  await sharp(sourcePath).removeAlpha().webp({ quality: 90 }).toFile(new URL(`../../public/mockups/${id}.webp`, import.meta.url).pathname);
  await sharp(out, { raw: { width: IW, height: IH, channels: 4 } })
    .webp({ quality: 90, alphaQuality: 100 })
    .toFile(new URL(`../../public/mockups/${id}-frame.webp`, import.meta.url).pathname);
  console.log(`Built public/mockups/${id}.webp and ${id}-frame.webp`);
}

for (const mockup of MOCKUPS) await build(mockup);
