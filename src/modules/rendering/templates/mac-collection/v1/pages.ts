import type { Background, Block, DocumentElement, Page, TextElement, TextGroupElement } from "@/modules/generation";
import type { FormatId } from "@/modules/rendering/domain/formats";
import { layoutOf } from "@/modules/rendering/templates/mac-case/v1/layouts";
import type { CollectionTemplateTextKey, DefaultPage, TemplateContext } from "@/modules/rendering/templates/types";

/**
 * mac-collection v1: a collection's summary post, one story of MAC's work across the
 * collection's cases (owner, 2026-12-01). Laid out on mac-case@1's layouts with its colours
 * and text styles, from free texts only: no client or case binding, no logos, no services
 * (those read a single case).
 *
 * - Carosello: the cover (the post's title and subtitle over the first image), one slide per
 *   theme (2–3: a service or a sector, with a head and body), and the usual Chiusura.
 * - Video: one Intro page, the title and subtitle above an animation of the images (at most
 *   five); with no image, the info alone.
 * - Presentazione: none (its file stays the cases' own pages).
 *
 * Images are chosen in code (each case's first favourite image, else its first), never by the AI.
 */

const WHITE = "#FFFFFF";
const GREY = "#EDEDF0";
const MUTED = "#01223499";
const LABEL_ON_PHOTO = "#FFFFFFA6";
const MUTED_ON_PHOTO = "#FFFFFFBF";
const WHITE_INK = "#FFFFFF";

const colour = (value: string): Background => ({ kind: "colour", value });

/** Video: the animation shows at most five images. */
const MAX_ANIMATION_IMAGES = 5;
/** A post has at most three themes. */
export const MAX_THEMES = 3;

/**
 * The longest each text may be, in characters with spaces: what fits its box in Carosello and
 * Video (the smaller of the two). The AI is told these, and a longer text is refused.
 */
export const TEXT_LIMITS: Readonly<Record<CollectionTemplateTextKey, number>> = Object.freeze({
  title: 50,
  subtitle: 100,
  theme1Label: 32,
  theme1Head: 45,
  theme1Body: 300,
  theme2Label: 32,
  theme2Head: 45,
  theme2Body: 300,
  theme3Label: 32,
  theme3Head: 45,
  theme3Body: 300,
});

/** Fixed template copy: the label above the post's title. */
const COVER_LABEL = "I nostri progetti";

type TextOptions = Pick<TextElement, "colour" | "align" | "columns" | "size">;

/** The builders of one build: every block and element gets a fresh id from `ctx.newId`. */
function kit(ctx: TemplateContext) {
  const textOf = (key: CollectionTemplateTextKey) => ctx.texts[key] ?? "";
  const clean = (o: TextOptions): TextOptions => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as TextOptions;
  const text = (style: TextElement["style"], words: string, o: TextOptions = {}): TextElement => ({
    elementId: ctx.newId(),
    type: "text",
    style,
    ...clean(o),
    text: words,
    provenance: "generated",
  });
  const group = (align: TextGroupElement["align"], items: TextElement[], splitAt?: number): TextGroupElement => ({
    elementId: ctx.newId(),
    type: "text_group",
    align,
    ...(splitAt === undefined ? {} : { splitAt }),
    items,
  });
  const block = (name: string, elements: DocumentElement[], o: Partial<Pick<Block, "background" | "padding" | "paddingTop" | "ink">> = {}): Block => ({
    blockId: ctx.newId(),
    name,
    background: o.background ?? colour(GREY),
    ...(o.padding === undefined ? {} : { padding: o.padding }),
    ...(o.paddingTop === undefined ? {} : { paddingTop: o.paddingTop }),
    ...(o.ink === undefined ? {} : { ink: o.ink }),
    elements,
  });
  const imageAt = (i: number): string | null => ctx.images[i] ?? null;
  return { textOf, text, group, block, imageAt };
}

interface PageSpec {
  pageKey: string;
  name: string;
  role: Page["role"];
  section: Page["section"];
  background: string;
  margin: number;
  layoutId: string;
  decoration?: Page["decoration"];
  blocks: Block[];
}

const page = (formatId: FormatId, s: PageSpec): Page => {
  const { rows, cols, areas } = layoutOf(formatId, s.layoutId);
  if (areas.length !== s.blocks.length) throw new Error(`mac-collection@1 ${formatId} ${s.pageKey}: ${s.blocks.length} blocks for ${s.layoutId}`);
  return {
    pageKey: s.pageKey,
    name: s.name,
    role: s.role,
    section: s.section,
    background: colour(s.background),
    grid: { layoutId: s.layoutId, rows: [...rows], cols: [...cols] },
    margin: s.margin,
    ...(s.decoration === undefined ? {} : { decoration: s.decoration }),
    blocks: s.blocks,
  };
};

// ---------------------------------------------------------------------------
// Carosello
// ---------------------------------------------------------------------------

/** Carosello cover: the label at the top, the post's title and subtitle at the bottom, over the first image (grey without one). */
function caroselloCover(ctx: TemplateContext): Page[] {
  const k = kit(ctx);
  const assetId = k.imageAt(0);
  const onPhoto = assetId !== null;
  return [
    page("carosello_1_1", {
      pageKey: "intro",
      name: "Copertina",
      role: "intro",
      section: "intro",
      background: GREY,
      margin: 24,
      layoutId: "one",
      blocks: [
        k.block(
          "Raccolta",
          [
            k.group(
              "split",
              [
                k.text("lab", COVER_LABEL, { colour: onPhoto ? LABEL_ON_PHOTO : undefined, size: 18 }),
                k.text("xl", k.textOf("title"), { size: 56 }),
                k.text("sub", k.textOf("subtitle"), { colour: onPhoto ? MUTED_ON_PHOTO : MUTED }),
              ],
              1,
            ),
          ],
          { background: onPhoto ? { kind: "image", assetId } : colour(GREY), padding: 60, ...(onPhoto ? { ink: WHITE_INK } : {}) },
        ),
      ],
    }),
  ];
}

const THEME_KEYS = [
  ["theme1Label", "theme1Head", "theme1Body"],
  ["theme2Label", "theme2Head", "theme2Body"],
  ["theme3Label", "theme3Head", "theme3Body"],
] as const satisfies readonly (readonly [CollectionTemplateTextKey, CollectionTemplateTextKey, CollectionTemplateTextKey])[];

/** Carosello themes: one slide per theme with a head or a body, its label above (as a case's Sfida slide). */
function caroselloThemes(ctx: TemplateContext): Page[] {
  const k = kit(ctx);
  return THEME_KEYS.flatMap(([label, head, body], i) => {
    if (k.textOf(head).trim() === "" && k.textOf(body).trim() === "") return [];
    return [
      page("carosello_1_1", {
        pageKey: `theme-${i + 1}`,
        name: `Tema ${i + 1}`,
        role: "body",
        section: "output",
        background: WHITE,
        margin: 24,
        layoutId: "one",
        blocks: [
          k.block(
            "Tema",
            [k.group("split", [k.text("lab", k.textOf(label), { size: 18 }), k.text("xl", k.textOf(head)), k.text("sub", k.textOf(body), { colour: MUTED, size: 22 })], 1)],
            { padding: 40 },
          ),
        ],
      }),
    ];
  });
}

/** Carosello Chiusura: the same as every carousel's (mac-case@1). */
function caroselloClosing(ctx: TemplateContext): Page[] {
  const k = kit(ctx);
  return [
    page("carosello_1_1", {
      pageKey: "closing",
      name: "Chiusura",
      role: "outro",
      section: "risultati",
      background: GREY,
      margin: 0,
      layoutId: "one",
      decoration: "star",
      blocks: [
        k.block(
          "Chiusura",
          [
            k.group("centre", [
              k.text("lab", "Al prossimo progetto", { align: "centre", size: 18 }),
              k.text("quote", "Non perderti i nostri progetti, continua a seguirci per scoprire tutte le novità che stiamo costruendo per voi", {
                align: "centre",
              }),
            ]),
          ],
          { background: { kind: "transparent" }, padding: 92 },
        ),
      ],
    }),
  ];
}

// ---------------------------------------------------------------------------
// Video
// ---------------------------------------------------------------------------

/** Video Intro: the post's title and subtitle above, the animation of the images below; with no image, the info alone. */
function videoIntro(ctx: TemplateContext): Page[] {
  const k = kit(ctx);
  const images = ctx.images.slice(0, MAX_ANIMATION_IMAGES);
  const info = k.block(
    "Raccolta",
    [k.group("top", [k.text("lab", COVER_LABEL), k.text("xl", k.textOf("title"), { size: 56 }), k.text("sub", k.textOf("subtitle"), { colour: MUTED })])],
    { padding: 60, paddingTop: 220 },
  );
  const animation = k.block(
    "Animazione",
    [{ elementId: ctx.newId(), type: "animation", animation: "carousel_04", assetIds: images, fit: "fit", size: 105 }],
    { padding: 0 },
  );
  return [
    page("video_9_16", {
      pageKey: "intro",
      name: "Intro",
      role: "intro",
      section: "intro",
      background: WHITE,
      margin: 24,
      layoutId: images.length === 0 ? "one" : "intro",
      blocks: images.length === 0 ? [info] : [info, animation],
    }),
  ];
}

// ---------------------------------------------------------------------------

const BY_FORMAT: Readonly<Record<FormatId, readonly DefaultPage[]>> = Object.freeze({
  presentazione_16_9: Object.freeze([]),
  carosello_1_1: Object.freeze([
    { key: "intro", name: "Copertina", build: caroselloCover },
    { key: "themes", name: "Temi", build: caroselloThemes },
    { key: "closing", name: "Chiusura", build: caroselloClosing },
  ]),
  video_9_16: Object.freeze([{ key: "intro", name: "Intro", build: videoIntro }]),
});

/** A format's default pages, in order. */
export const defaultPages = (formatId: FormatId): readonly DefaultPage[] => BY_FORMAT[formatId];

/** A new post has every default page of its format, in order. */
export function starterPages(formatId: FormatId, ctx: TemplateContext): Page[] {
  return BY_FORMAT[formatId].flatMap((d) => d.build(ctx));
}
