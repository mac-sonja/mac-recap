import { MOCKUP_DEVICES, type MockupDevice } from "@/modules/generation";
import { cornersOf, homography, invert, matrix3d, radii, type Mat3, type MockupSpec } from "./geometry";
import handPhone from "./hand-phone.json";
import laptop from "./laptop.json";

/** The mockups the generator offers, in the picker's order: the devices an image's `mockup` setup names. */
export const MOCKUP_IDS = MOCKUP_DEVICES;
export type MockupId = MockupDevice;

/** A mockup, ready to draw: its two layers (`scripts/mockups/build.mjs`) and the screen's mapping. */
export interface Mockup {
  id: MockupId;
  spec: MockupSpec;
  /** The photo as it is. */
  photo: string;
  /** The photo with the screen cut out: drawn over the media. */
  frame: string;
  /** Flat screen → photo, and back. */
  toPhoto: Mat3;
  toScreen: Mat3;
  /** The screen element's CSS transform and border radius. */
  transform: string;
  borderRadius: string;
}

function mockup(id: MockupId, spec: MockupSpec): Mockup {
  const { width: w, height: h } = spec.screen;
  const toPhoto = homography(
    [
      [0, 0],
      [w, 0],
      [w, h],
      [0, h],
    ],
    cornersOf(spec),
  );
  return {
    id,
    spec,
    photo: `/mockups/${id}.webp`,
    frame: `/mockups/${id}-frame.webp`,
    toPhoto,
    toScreen: invert(toPhoto),
    transform: matrix3d(toPhoto),
    borderRadius: radii(spec)
      .map((r) => `${r}px`)
      .join(" "),
  };
}

export const MOCKUPS: Readonly<Record<MockupId, Mockup>> = {
  "hand-phone": mockup("hand-phone", handPhone),
  laptop: mockup("laptop", laptop),
};
