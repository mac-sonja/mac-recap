import type { AnimationElement, AnimationId, Background, Block, Crop, DocumentElement, ImageElement, MediaFit, MockupSetup, Page, TextElement, TextStyle } from "@/modules/generation";
import { layouts, type FormatId, type Layout } from "@/modules/rendering";
import { it } from "@/shared/i18n/it";
import { findElement, type Selection } from "./selection";
import { parseColour, TEXT_COLOURS } from "./text-editing";

/** The Elementi a click adds to a block (Story 4.3c): Blocco and Animazione are not elements here. */
export const NEW_ELEMENTS = ["group", "title", "text", "number", "quote", "label", "image", "video"] as const;
export type NewElementKind = (typeof NEW_ELEMENTS)[number];

/** The document's limits (`generation`'s `MAX_BLOCKS_PER_PAGE`, `MAX_ELEMENTS_PER_BLOCK`; the tests hold them to the schema). */
export const MAX_BLOCKS_PER_PAGE = 6;
export const MAX_ELEMENTS_PER_BLOCK = 30;
/** The most pages a format holds (`generation`'s `MAX_PAGES_PER_FORMAT`). */
export const MAX_PAGES_PER_FORMAT = 50;
/** The most media an animation holds (`generation`'s `MAX_ANIMATION_ASSETS`). */
export const MAX_ANIMATION_MEDIA = 30;

/** A new block's background: the template's block grey (a template value, not a tool token). */
export const NEW_BLOCK_COLOUR = "#ededf0";

/** The grid id of a block count the format has no layout for: no template uses it, so the renderer stacks the blocks. */
export const COLUMN_LAYOUT_ID = "column";

/** What an edit did: the new pages and what to select, or why nothing changed. */
export type PageEdit =
  | { ok: true; pages: readonly Page[]; selection: NonNullable<Selection> }
  /** `empty`: a default page with nothing to show (Story 4.4c); `offBlock`: a file dropped outside every block (Story 4.5b). */
  | { ok: false; reason: "noBlock" | "pageFull" | "blockFull" | "nothing" | "empty" | "offBlock" | "formatFull" }
  /** A layout with fewer cells than the page's filled blocks: `over` blocks too many. */
  | { ok: false; reason: "over"; over: number };

const refused = (reason: Exclude<Extract<PageEdit, { ok: false }>["reason"], "over">): PageEdit => ({ ok: false, reason });

const newText = (newId: () => string, style: TextStyle, text: string): TextElement => ({
  elementId: newId(),
  type: "text",
  style,
  text,
  provenance: "human_added",
});

/** A new element of `kind` (mockup `ELEMENTS`): texts with their placeholder words, an empty image or video. */
export function newElement(kind: NewElementKind, newId: () => string): DocumentElement {
  const words = it.configurator.newTexts;
  switch (kind) {
    case "group":
      return {
        elementId: newId(),
        type: "text_group",
        align: "split",
        splitAt: 1,
        items: [newText(newId, "lab", words.label), newText(newId, "title", words.groupTitle), newText(newId, "text", words.text)],
      };
    case "title":
      return newText(newId, "title", words.title);
    case "text":
      return newText(newId, "text", words.text);
    case "number":
      return newText(newId, "num", words.number);
    case "quote":
      return newText(newId, "quote", words.quote);
    case "label":
      return newText(newId, "lab", words.label);
    case "image":
    case "video":
      return { elementId: newId(), type: kind, assetId: null, fit: "crop" };
  }
}

/** Sets `page`'s grid to the format's first layout for its block count, or one column; at 0 blocks it stays. */
export function restartGrid(page: Page, formatId: FormatId, template: string): void {
  const n = page.blocks.length;
  if (n === 0) return;
  const layout = layouts(formatId, template).find((l) => l.areas.length === n);
  page.grid =
    layout === undefined
      ? { layoutId: COLUMN_LAYOUT_ID, rows: Array.from({ length: n }, () => 1), cols: [1] }
      : { layoutId: layout.layoutId, rows: [...layout.rows], cols: [...layout.cols] };
}

/** A copy of `block` with fresh block and element ids (inside Testi groups and rows too). */
export function withFreshIds(block: Block, newId: () => string): Block {
  const renew = (el: DocumentElement): DocumentElement =>
    el.type === "text_group"
      ? { ...el, elementId: newId(), items: el.items.map((item) => ({ ...item, elementId: newId() })) }
      : el.type === "row"
        ? { ...el, elementId: newId(), items: el.items.map((item) => renew(item) as (typeof el.items)[number]) }
        : { ...el, elementId: newId() };
  const copy = structuredClone(block);
  return { ...copy, blockId: newId(), elements: copy.elements.map(renew) };
}

/** Copies the page at `index`, applies `edit` to the copy, and puts it in place of the original. */
function withPage(pages: readonly Page[], index: number, edit: (page: Page) => void): readonly Page[] {
  const copy = structuredClone(pages[index]!);
  edit(copy);
  return pages.map((p, i) => (i === index ? copy : p));
}

/** `kind` appended to the selected block (or the selected element's block), and selected. */
export function addElement(pages: readonly Page[], selection: Selection, kind: NewElementKind, newId: () => string): PageEdit {
  const index = selection === null ? -1 : pages.findIndex((p) => p.pageKey === selection.pageKey);
  const blockId = selection?.blockId;
  const block = index < 0 || blockId === undefined ? undefined : pages[index]!.blocks.find((b) => b.blockId === blockId);
  if (block === undefined) return refused("noBlock");
  if (block.elements.length >= MAX_ELEMENTS_PER_BLOCK) return refused("blockFull");
  const element = newElement(kind, newId);
  const next = withPage(pages, index, (page) => page.blocks.find((b) => b.blockId === blockId)!.elements.push(element));
  return { ok: true, pages: next, selection: { pageKey: pages[index]!.pageKey, blockId, elementId: element.elementId } };
}

/** A Media file to put on a page (Story 4.5b): its asset id and whether it is an image or a video. */
export interface MediaFile {
  id: string;
  kind: "image" | "video";
}

/** Where a Media file goes: a dropped tile's target, or the selection a clicked tile fills. */
export type MediaTarget = { pageKey: string; blockId?: string; elementId?: string };

/**
 * `file` put on page `target.pageKey` (Story 4.5b, mockup `wireBlock`): onto the image or
 * video `target.elementId`, it takes the file (its type the file's kind, its fit kept,
 * its crop dropped); anywhere else in block `target.blockId`, a new element of the file's
 * kind (`fill`) goes before the element under the pointer (`at: "before"`, a drop) or at
 * the end (`at: "end"`, a click). The placed element is selected. Media sit only at a
 * block's top level, so a target inside a Testi group goes before that group.
 */
export function placeMedia(pages: readonly Page[], target: MediaTarget, file: MediaFile, at: "before" | "end", newId: () => string): PageEdit {
  const index = pages.findIndex((p) => p.pageKey === target.pageKey);
  if (index < 0) return refused("nothing");
  const { blockId, elementId } = target;
  if (blockId === undefined) return refused("offBlock");
  const block = pages[index]!.blocks.find((b) => b.blockId === blockId);
  if (block === undefined) return refused("offBlock");
  const pageKey = pages[index]!.pageKey;
  const under = elementId === undefined ? -1 : block.elements.findIndex((el) => findElement([el], elementId) !== undefined);
  const hit = under < 0 ? undefined : block.elements[under];
  if (hit !== undefined && (hit.type === "image" || hit.type === "video")) {
    if (hit.assetId === file.id && hit.type === file.kind) return refused("nothing");
    const next = withPage(pages, index, (page) => {
      const elements = page.blocks.find((b) => b.blockId === blockId)!.elements;
      elements[under] = { elementId: hit.elementId, type: file.kind, assetId: file.id, fit: hit.fit };
    });
    return { ok: true, pages: next, selection: { pageKey, blockId, elementId: hit.elementId } };
  }
  if (block.elements.length >= MAX_ELEMENTS_PER_BLOCK) return refused("blockFull");
  const element: DocumentElement = { elementId: newId(), type: file.kind, assetId: file.id, fit: "crop" };
  const next = withPage(pages, index, (page) => {
    const elements = page.blocks.find((b) => b.blockId === blockId)!.elements;
    elements.splice(at === "before" && under >= 0 ? under : elements.length, 0, element);
  });
  return { ok: true, pages: next, selection: { pageKey, blockId, elementId: element.elementId } };
}

/** Edits the top-level image or video `elementId` of page `pageKey` (media sit only at a block's top level); `pages` itself when `edit` returns it unchanged. */
function withMedia(
  pages: readonly Page[],
  pageKey: string,
  elementId: string,
  edit: (el: Extract<DocumentElement, { type: "image" | "video" }>) => Extract<DocumentElement, { type: "image" | "video" }>,
): readonly Page[] {
  const index = pages.findIndex((p) => p.pageKey === pageKey);
  if (index < 0) return pages;
  for (const [b, block] of pages[index]!.blocks.entries()) {
    const at = block.elements.findIndex((el) => el.elementId === elementId);
    const el = at < 0 ? undefined : block.elements[at];
    if (el === undefined) continue;
    if (el.type !== "image" && el.type !== "video") return pages;
    const next = edit(el);
    if (next === el) return pages;
    return withPage(pages, index, (page) => {
      page.blocks[b]!.elements[at] = next;
    });
  }
  return pages;
}

/** What the Animazione dialog chose (Story 4.5c): the animation and its media, in order. */
export interface AnimationChoice {
  animation: AnimationId;
  assetIds: readonly string[];
}

/**
 * A new animation (C35) in block `blockId` of page `pageKey`: Adatta, 100 %; selected. It goes
 * before the top-level element holding `beforeElementId` (a drop, Story 4.3e), else at the end.
 */
export function insertAnimation(
  pages: readonly Page[],
  pageKey: string,
  blockId: string,
  choice: AnimationChoice,
  newId: () => string,
  beforeElementId?: string,
): PageEdit {
  const index = pages.findIndex((p) => p.pageKey === pageKey);
  const block = index < 0 ? undefined : pages[index]!.blocks.find((b) => b.blockId === blockId);
  if (block === undefined) return refused("noBlock");
  if (block.elements.length >= MAX_ELEMENTS_PER_BLOCK) return refused("blockFull");
  const element: AnimationElement = { elementId: newId(), type: "animation", animation: choice.animation, assetIds: [...choice.assetIds], fit: "fit" };
  const pos = dropIndex(block.elements, beforeElementId);
  const next = withPage(pages, index, (page) => page.blocks.find((b) => b.blockId === blockId)!.elements.splice(pos, 0, element));
  return { ok: true, pages: next, selection: { pageKey, blockId, elementId: element.elementId } };
}

/**
 * A media file put at `beforeElementId` in block `blockId` (or at its end): an image or video
 * element, Riempi, selected (owner 2026-12-11: a mockup's Inserisci, then with its `mockup` setup,
 * so a double-click reopens it). `noBlock` / `blockFull` as `insertAnimation`.
 */
export function insertMedia(
  pages: readonly Page[],
  pageKey: string,
  blockId: string,
  file: MediaFile,
  newId: () => string,
  beforeElementId?: string,
  mockup?: MockupSetup,
): PageEdit {
  const index = pages.findIndex((p) => p.pageKey === pageKey);
  const block = index < 0 ? undefined : pages[index]!.blocks.find((b) => b.blockId === blockId);
  if (block === undefined) return refused("noBlock");
  if (block.elements.length >= MAX_ELEMENTS_PER_BLOCK) return refused("blockFull");
  const element: DocumentElement =
    file.kind === "image" && mockup !== undefined
      ? { elementId: newId(), type: "image", assetId: file.id, fit: "crop", mockup: { ...mockup } }
      : { elementId: newId(), type: file.kind, assetId: file.id, fit: "crop" };
  const pos = dropIndex(block.elements, beforeElementId);
  const next = withPage(pages, index, (page) => page.blocks.find((b) => b.blockId === blockId)!.elements.splice(pos, 0, element));
  return { ok: true, pages: next, selection: { pageKey, blockId, elementId: element.elementId } };
}

/**
 * Image `elementId` of page `pageKey` (a block's top-level element) made again in the mockup
 * generator (owner 2026-12-11): its new file and setup; its fit and crop stay. `pages` itself when
 * there is no such image.
 */
export function withMockup(pages: readonly Page[], pageKey: string, elementId: string, assetId: string, mockup: MockupSetup): readonly Page[] {
  const index = pages.findIndex((p) => p.pageKey === pageKey);
  if (index < 0) return pages;
  for (const [b, block] of pages[index]!.blocks.entries()) {
    const at = block.elements.findIndex((el) => el.elementId === elementId);
    if (at < 0) continue;
    const el = block.elements[at]!;
    if (el.type !== "image") return pages;
    const next: ImageElement = { ...el, assetId, mockup: { ...mockup } };
    return withPage(pages, index, (page) => {
      page.blocks[b]!.elements[at] = next;
    });
  }
  return pages;
}

const sameIds = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id, i) => id === b[i]);

/**
 * Animation `elementId` of page `pageKey` (a block's top-level element) with `patch` applied:
 * its type, media, fit or size (50–150). `pages` itself when nothing changes.
 */
export function withAnimation(
  pages: readonly Page[],
  pageKey: string,
  elementId: string,
  patch: Partial<Pick<AnimationElement, "animation" | "fit" | "size"> & { assetIds: readonly string[] }>,
): readonly Page[] {
  const index = pages.findIndex((p) => p.pageKey === pageKey);
  if (index < 0) return pages;
  for (const [b, block] of pages[index]!.blocks.entries()) {
    const at = block.elements.findIndex((el) => el.elementId === elementId);
    if (at < 0) continue;
    const el = block.elements[at]!;
    if (el.type !== "animation") return pages;
    const size = patch.size === undefined ? el.size : Math.min(150, Math.max(50, patch.size));
    const next: AnimationElement = {
      ...el,
      ...(patch.animation === undefined ? {} : { animation: patch.animation }),
      ...(patch.assetIds === undefined ? {} : { assetIds: [...patch.assetIds] }),
      ...(patch.fit === undefined ? {} : { fit: patch.fit }),
      ...(size === undefined ? {} : { size }),
    };
    if (next.animation === el.animation && sameIds(next.assetIds, el.assetIds) && next.fit === el.fit && next.size === el.size) return pages;
    return withPage(pages, index, (page) => {
      page.blocks[b]!.elements[at] = next;
    });
  }
  return pages;
}

/** **Adattamento** (Story 4.5b-3): the image or video takes `fit`; any other fit than Ritaglia drops its crop. */
export function withFit(pages: readonly Page[], pageKey: string, elementId: string, fit: MediaFit): readonly Page[] {
  return withMedia(pages, pageKey, elementId, (el) => {
    if (el.fit === fit) return el;
    const { crop, ...rest } = el;
    return fit === "crop" && crop !== undefined ? { ...rest, fit, crop } : { ...rest, fit };
  });
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * Ritaglia's drag or Zoom (Story 4.5b-3): the cropped image or video shows `crop`, kept in the
 * schema's range (x, y 0–1, zoom 1–4). A Riempi one (older pages) becomes Ritaglia: it looks the same.
 */
export function withCrop(pages: readonly Page[], pageKey: string, elementId: string, crop: Crop): readonly Page[] {
  const next = { x: clamp(crop.x, 0, 1), y: clamp(crop.y, 0, 1), zoom: clamp(crop.zoom, 1, 4) };
  return withMedia(pages, pageKey, elementId, (el) => {
    if (el.fit === "fit") return el;
    if (el.fit === "fill") return { ...el, fit: "crop", crop: next };
    const now = el.crop;
    if (now !== undefined && now.x === next.x && now.y === next.y && now.zoom === next.zoom) return el;
    return { ...el, crop: next };
  });
}

/**
 * Every image and video showing one of `assetIds` emptied (`assetId: null`), and every
 * page or block background showing one back to its default colour (page white, block
 * grey), in every page of `pages`: a file the server no longer accepts taken off the page
 * (Story 4.5b). `pages` itself when none shows one.
 */
export function clearAssets(pages: readonly Page[], assetIds: readonly string[]): readonly Page[] {
  const gone = new Set(assetIds.map((id) => id.toLowerCase()));
  const hit = (el: DocumentElement) => (el.type === "image" || el.type === "video") && el.assetId !== null && gone.has(el.assetId.toLowerCase());
  const goneBg = (bg: Background) => bg.kind === "image" && gone.has(bg.assetId.toLowerCase());
  const blockHit = (b: Block) => goneBg(b.background) || b.elements.some(hit);
  let changed = false;
  const next = pages.map((page) => {
    if (!goneBg(page.background) && !page.blocks.some(blockHit)) return page;
    changed = true;
    return {
      ...page,
      background: goneBg(page.background) ? swatchBackground(BACKGROUND_SWATCHES[0]) : page.background,
      blocks: page.blocks.map((b) =>
        blockHit(b)
          ? {
              ...b,
              background: goneBg(b.background) ? ({ kind: "colour", value: NEW_BLOCK_COLOUR } as const) : b.background,
              elements: b.elements.map((el) => (hit(el) ? { ...el, assetId: null } : el)),
            }
          : b,
      ),
    };
  });
  return changed ? next : pages;
}

/**
 * A deleted file forgotten by `pages` (owner 2026-12-04): its images and videos emptied and
 * its backgrounds reset ({@link clearAssets}), and it taken out of every animation's media
 * (`assetIds`) and every text's source refs (`{ kind: "asset", id }`), so nothing on the
 * pages still names it. `pages` itself when none does.
 */
export function forgetAssets(pages: readonly Page[], assetIds: readonly string[]): readonly Page[] {
  const gone = new Set(assetIds.map((id) => id.toLowerCase()));
  const goneRef = (value: unknown) =>
    value !== null && typeof value === "object" && (value as { kind?: unknown }).kind === "asset" && typeof (value as { id?: unknown }).id === "string" && gone.has((value as { id: string }).id.toLowerCase());
  const walk = (value: unknown): unknown => {
    if (Array.isArray(value)) {
      let changed = false;
      const out: unknown[] = [];
      for (const item of value) {
        if (goneRef(item)) {
          changed = true;
          continue;
        }
        const next = walk(item);
        if (next !== item) changed = true;
        out.push(next);
      }
      return changed ? out : value;
    }
    if (value === null || typeof value !== "object") return value;
    let changed = false;
    const out: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value)) {
      let next: unknown;
      if (key === "assetIds" && Array.isArray(child)) {
        const kept = child.filter((id) => typeof id !== "string" || !gone.has(id.toLowerCase()));
        next = kept.length === child.length ? child : kept;
      } else next = walk(child);
      if (next !== child) changed = true;
      out[key] = next;
    }
    return changed ? out : value;
  };
  return walk(clearAssets(pages, assetIds)) as readonly Page[];
}

/** `block` put on page `pageKey` after block `after` (else at the end), the grid restarted, and selected. */
function insertBlock(pages: readonly Page[], pageKey: string, after: string | undefined, block: Block, formatId: FormatId, template: string): PageEdit {
  const index = pages.findIndex((p) => p.pageKey === pageKey);
  if (index < 0) return refused("nothing");
  if (pages[index]!.blocks.length >= MAX_BLOCKS_PER_PAGE) return refused("pageFull");
  const next = withPage(pages, index, (page) => {
    const at = page.blocks.findIndex((b) => b.blockId === after);
    page.blocks.splice(at < 0 ? page.blocks.length : at + 1, 0, block);
    restartGrid(page, formatId, template);
  });
  return { ok: true, pages: next, selection: { pageKey, blockId: block.blockId } };
}

/** An empty block: "Blocco", the template's grey. */
const emptyBlock = (newId: () => string): Block => ({
  blockId: newId(),
  name: it.configurator.edit.newBlock,
  background: { kind: "colour", value: NEW_BLOCK_COLOUR },
  elements: [],
});

/** An empty block ("Blocco", the template's grey) after block `after` of page `pageKey`, else at the end. */
export function addBlock(pages: readonly Page[], pageKey: string, after: string | undefined, formatId: FormatId, template: string, newId: () => string): PageEdit {
  return insertBlock(pages, pageKey, after, emptyBlock(newId), formatId, template);
}

/** A block with no elements and no image background: a layout may add or remove it. */
const isEmpty = (block: Block) => block.elements.length === 0 && block.background.kind !== "image";

const sameTracks = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((v, i) => v === b[i]);

/**
 * Page `pageKey` laid out as `layout` (Story 4.4a), its track sizes reset and the page
 * selected. More cells add empty blocks at the end; fewer remove empty blocks, last
 * first, and refuse (`over`) when filled blocks would have to go.
 */
export function applyLayout(pages: readonly Page[], pageKey: string, layout: Layout, newId: () => string): PageEdit {
  const index = pages.findIndex((p) => p.pageKey === pageKey);
  if (index < 0) return refused("nothing");
  const page = pages[index]!;
  const cells = layout.areas.length;
  const n = page.blocks.length;
  if (cells === n && page.grid.layoutId === layout.layoutId && sameTracks(page.grid.rows, layout.rows) && sameTracks(page.grid.cols, layout.cols)) {
    return refused("nothing");
  }
  const over = n - cells - page.blocks.filter(isEmpty).length;
  if (over > 0) return { ok: false, reason: "over", over };
  const next = withPage(pages, index, (copy) => {
    while (copy.blocks.length < cells) copy.blocks.push(emptyBlock(newId));
    for (let i = copy.blocks.length - 1; i >= 0 && copy.blocks.length > cells; i--) if (isEmpty(copy.blocks[i]!)) copy.blocks.splice(i, 1);
    copy.grid = { layoutId: layout.layoutId, rows: [...layout.rows], cols: [...layout.cols] };
  });
  return { ok: true, pages: next, selection: { pageKey } };
}

/** The layouts **Mescola** cycles through for a page of `blocks` blocks: shown only when there are two or more. */
export const shuffleChoices = (formatId: FormatId, template: string, blocks: number): readonly Layout[] =>
  layouts(formatId, template).filter((l) => l.areas.length === blocks);

/**
 * **Mescola**: page `pageKey` on the next layout with its number of blocks, back to the
 * first after the last (the first from a grid not among them); track sizes reset, the
 * blocks stay. `pages` itself when there is nothing to cycle through.
 */
export function shuffleLayout(pages: readonly Page[], pageKey: string, formatId: FormatId, template: string): readonly Page[] {
  const index = pages.findIndex((p) => p.pageKey === pageKey);
  if (index < 0) return pages;
  const page = pages[index]!;
  const choices = shuffleChoices(formatId, template, page.blocks.length);
  if (choices.length < 2) return pages;
  const at = choices.findIndex((l) => l.layoutId === page.grid.layoutId);
  const layout = choices[(at + 1) % choices.length]!;
  return withPage(pages, index, (copy) => {
    copy.grid = { layoutId: layout.layoutId, rows: [...layout.rows], cols: [...layout.cols] };
  });
}

/** Sfondo's swatches (C30): the template's palette and transparent, the same as the text's. */
export const BACKGROUND_SWATCHES = TEXT_COLOURS;
export type BackgroundSwatch = (typeof BACKGROUND_SWATCHES)[number];

/** A swatch as a background. */
export const swatchBackground = (swatch: BackgroundSwatch): Background =>
  swatch === "transparent" ? { kind: "transparent" } : { kind: "colour", value: swatch };

/** A typed background colour: `#rrggbb` (the `#` optional, any case) or "Trasparente"; undefined for anything else. */
export function parseBackground(typed: string): Background | undefined {
  const parsed = parseColour(typed);
  if (parsed === "transparent") return { kind: "transparent" };
  // A background has no alpha: `#rrggbbaa` is not one.
  return parsed !== undefined && parsed.length === 7 ? { kind: "colour", value: parsed } : undefined;
}

const sameBackground = (a: Background, b: Background) =>
  a.kind === b.kind && (a.kind !== "colour" || a.value.toLowerCase() === (b as Extract<Background, { kind: "colour" }>).value.toLowerCase()) && (a.kind !== "image" || a.assetId === (b as Extract<Background, { kind: "image" }>).assetId);

/** Sets the background of block `blockId`, or of page `pageKey` without one; `pages` itself when it already has it. */
export function setBackground(pages: readonly Page[], pageKey: string, blockId: string | undefined, background: Background): readonly Page[] {
  const index = pages.findIndex((p) => p.pageKey === pageKey);
  if (index < 0) return pages;
  const page = pages[index]!;
  const target = blockId === undefined ? page : page.blocks.find((b) => b.blockId === blockId);
  if (target === undefined || sameBackground(target.background, background)) return pages;
  return withPage(pages, index, (copy) => {
    const into = blockId === undefined ? copy : copy.blocks.find((b) => b.blockId === blockId)!;
    into.background = background;
  });
}

/** A copy of `block`, with fresh ids, after the selected block, else at the end of the selected page. */
export function pasteBlock(pages: readonly Page[], selection: Selection, block: Block, formatId: FormatId, template: string, newId: () => string): PageEdit {
  if (selection === null) return refused("nothing");
  return insertBlock(pages, selection.pageKey, selection.blockId, withFreshIds(block, newId), formatId, template);
}

/**
 * Removes element `elementId` from `elements`, inside Testi groups and rows too. A group
 * or row left empty goes with it; a split group's `splitAt` is clamped to its texts.
 */
function removeFrom(elements: DocumentElement[], elementId: string): boolean {
  const at = elements.findIndex((el) => el.elementId === elementId);
  if (at >= 0) {
    elements.splice(at, 1);
    return true;
  }
  for (const [i, el] of elements.entries()) {
    if (el.type !== "text_group" && el.type !== "row") continue;
    if (!removeFrom(el.items as DocumentElement[], elementId)) continue;
    if (el.items.length === 0) elements.splice(i, 1);
    else if (el.type === "text_group" && el.splitAt !== undefined && el.splitAt > el.items.length) el.splitAt = el.items.length;
    return true;
  }
  return false;
}

/**
 * The selected element removed (its block then selected), or the selected block (its page
 * then selected, the grid restarted). A page alone is not removed here (4.13).
 */
export function removeSelection(pages: readonly Page[], selection: Selection, formatId: FormatId, template: string): PageEdit {
  if (selection?.blockId === undefined) return refused("nothing");
  const { pageKey, blockId, elementId } = selection;
  const index = pages.findIndex((p) => p.pageKey === pageKey);
  const block = index < 0 ? undefined : pages[index]!.blocks.find((b) => b.blockId === blockId);
  if (block === undefined) return refused("nothing");
  if (elementId !== undefined) {
    let removed = false;
    const next = withPage(pages, index, (page) => {
      removed = removeFrom(page.blocks.find((b) => b.blockId === blockId)!.elements, elementId);
    });
    return removed ? { ok: true, pages: next, selection: { pageKey, blockId } } : refused("nothing");
  }
  const next = withPage(pages, index, (page) => {
    page.blocks = page.blocks.filter((b) => b.blockId !== blockId);
    restartGrid(page, formatId, template);
  });
  return { ok: true, pages: next, selection: { pageKey } };
}

/**
 * **+ Aggiungi pagina** (Story 4.13, mockup `addPage`): "Nuova pagina", white, one empty
 * block, after page `after` in its section; with none, at the end of the Output section
 * (after the last Output page, else the last Intro page, else first). Selected.
 */
export function addPage(pages: readonly Page[], after: string | undefined, formatId: FormatId, template: string, newId: () => string): PageEdit {
  if (pages.length >= MAX_PAGES_PER_FORMAT) return refused("formatFull");
  const anchor = after === undefined ? -1 : pages.findIndex((p) => p.pageKey === after);
  const lastOf = (section: Page["section"]) => pages.reduce((at, p, i) => (p.section === section ? i : at), -1);
  const output = lastOf("output");
  const at = anchor >= 0 ? anchor + 1 : (output >= 0 ? output : lastOf("intro")) + 1;
  const section = anchor >= 0 ? pages[anchor]!.section : "output";
  const page: Page = {
    pageKey: `p-${newId()}`,
    name: it.configurator.pages.newPage,
    role: "body",
    section,
    background: { kind: "colour", value: BACKGROUND_SWATCHES[0] },
    grid: { layoutId: COLUMN_LAYOUT_ID, rows: [1], cols: [1] },
    blocks: [emptyBlock(newId)],
  };
  restartGrid(page, formatId, template);
  return { ok: true, pages: [...pages.slice(0, at), page, ...pages.slice(at)], selection: { pageKey: page.pageKey } };
}

/** **Elimina pagina** (Story 4.13): page `pageKey` taken out; `pages` itself when there is none. */
export function deletePage(pages: readonly Page[], pageKey: string): readonly Page[] {
  const next = pages.filter((p) => p.pageKey !== pageKey);
  return next.length === pages.length ? pages : next;
}

/**
 * A Pagine thumbnail dropped on another (Story 4.13): page `from` moves before page `to`
 * when dragged up, after it when dragged down; it keeps its section. `pages` itself when
 * nothing moves.
 */
export function movePage(pages: readonly Page[], from: string, to: string): readonly Page[] {
  const a = pages.findIndex((p) => p.pageKey === from);
  const b = pages.findIndex((p) => p.pageKey === to);
  if (a < 0 || b < 0 || a === b) return pages;
  const next = [...pages];
  const [moved] = next.splice(a, 1);
  next.splice(b, 0, moved!);
  return next;
}

/** Where a drag on the canvas lands (Story 4.3e): a page, a block of it, and the element under the pointer. */
export interface DropTarget {
  pageKey: string;
  /** Undefined: the page outside every block. */
  blockId?: string;
  /** Any element under the pointer: the drop goes before the block's top-level element holding it. Undefined: at the block's end. */
  beforeElementId?: string;
}

/** A block of a page, by keys. */
export interface BlockRef {
  pageKey: string;
  blockId: string;
}

/** The index of the top-level element of `elements` holding `elementId` (itself or inside it); its length when none. */
function dropIndex(elements: readonly DocumentElement[], elementId: string | undefined): number {
  const at = elementId === undefined ? -1 : elements.findIndex((el) => findElement([el], elementId) !== undefined);
  return at < 0 ? elements.length : at;
}

/** The page index and block of `target`, or why there is none. */
function blockAt(pages: readonly Page[], pageKey: string, blockId: string | undefined): { index: number; block: Block } | { refusal: PageEdit } {
  const index = pages.findIndex((p) => p.pageKey === pageKey);
  if (index < 0) return { refusal: refused("nothing") };
  if (blockId === undefined) return { refusal: refused("offBlock") };
  const block = pages[index]!.blocks.find((b) => b.blockId === blockId);
  return block === undefined ? { refusal: refused("offBlock") } : { index, block };
}

/**
 * An Elementi button dropped on the canvas (Story 4.3e, mockup `addElement`): a new `kind`
 * before the top-level element under the pointer, else at the block's end; selected. Off
 * every block it is refused (`offBlock`), and in a full block (`blockFull`).
 */
export function insertNewElement(pages: readonly Page[], target: DropTarget, kind: NewElementKind, newId: () => string): PageEdit {
  const at = blockAt(pages, target.pageKey, target.blockId);
  if ("refusal" in at) return at.refusal;
  const { index, block } = at;
  if (block.elements.length >= MAX_ELEMENTS_PER_BLOCK) return refused("blockFull");
  const element = newElement(kind, newId);
  const pos = dropIndex(block.elements, target.beforeElementId);
  const next = withPage(pages, index, (page) => page.blocks.find((b) => b.blockId === block.blockId)!.elements.splice(pos, 0, element));
  return { ok: true, pages: next, selection: { pageKey: target.pageKey, blockId: block.blockId, elementId: element.elementId } };
}

/**
 * Element `from.elementId` dragged to `target` (Story 4.3e, mockup `wireBlock`): taken out
 * of where it was (a Testi group or a row too, which goes when left empty, a group's
 * `splitAt` kept within its texts), then put before the top-level element under the
 * pointer, else at the target block's end, as a top-level element; selected. Within one
 * block, a target after the element shifts by one. Refused: off every block (`offBlock`), a
 * full target block (`blockFull`), and the element dropped where it already is (`nothing`).
 */
export function moveElement(pages: readonly Page[], from: BlockRef & { elementId: string }, target: DropTarget): PageEdit {
  const source = blockAt(pages, from.pageKey, from.blockId);
  if ("refusal" in source) return refused("nothing");
  if (findElement(source.block.elements, from.elementId) === undefined) return refused("nothing");
  const dest = blockAt(pages, target.pageKey, target.blockId);
  if ("refusal" in dest) return dest.refusal;
  const sameBlock = source.index === dest.index && source.block.blockId === dest.block.blockId;
  const srcTop = source.block.elements.findIndex((el) => el.elementId === from.elementId);
  let pos = dropIndex(dest.block.elements, target.beforeElementId);
  // A top-level element dropped on itself, or just before the next one, stays where it is.
  if (sameBlock && srcTop >= 0 && (pos === srcTop || pos === srcTop + 1)) return refused("nothing");
  const copy = pages.map((p, i) => (i === source.index || i === dest.index ? structuredClone(p) : p));
  const srcElements = copy[source.index]!.blocks.find((b) => b.blockId === source.block.blockId)!.elements;
  const destElements = copy[dest.index]!.blocks.find((b) => b.blockId === dest.block.blockId)!.elements;
  const moved = structuredClone(findElement(srcElements, from.elementId)!);
  // The top-level element holding it, which goes with it when it is the element itself or a container left empty.
  const holder = dropIndex(srcElements, from.elementId);
  const before = srcElements.length;
  removeFrom(srcElements, from.elementId);
  if (sameBlock && srcElements.length < before && holder < pos) pos--;
  if (destElements.length >= MAX_ELEMENTS_PER_BLOCK) return refused("blockFull");
  destElements.splice(pos, 0, moved);
  return { ok: true, pages: copy, selection: { pageKey: target.pageKey, blockId: dest.block.blockId, elementId: from.elementId } };
}

/**
 * "⠿ Sposta" (or a block's only element) dropped on another block (Story 4.3e): the two
 * blocks change places, on one page or across two. Each takes the other's grid cell and
 * keeps its own contents and background; the grids stay. The dragged block is selected.
 */
export function swapBlocks(pages: readonly Page[], a: BlockRef, b: BlockRef): PageEdit {
  const pa = pages.findIndex((p) => p.pageKey === a.pageKey);
  const pb = pages.findIndex((p) => p.pageKey === b.pageKey);
  const ia = pa < 0 ? -1 : pages[pa]!.blocks.findIndex((x) => x.blockId === a.blockId);
  const ib = pb < 0 ? -1 : pages[pb]!.blocks.findIndex((x) => x.blockId === b.blockId);
  if (ia < 0 || ib < 0 || (pa === pb && ia === ib)) return refused("nothing");
  const copy = pages.map((p, i) => (i === pa || i === pb ? structuredClone(p) : p));
  const blockA = copy[pa]!.blocks[ia]!;
  copy[pa]!.blocks[ia] = copy[pb]!.blocks[ib]!;
  copy[pb]!.blocks[ib] = blockA;
  return { ok: true, pages: copy, selection: { pageKey: b.pageKey, blockId: a.blockId } };
}

/**
 * "⠿ Sposta" dropped on another page outside its blocks (Story 4.3e): block `from` moves to
 * the end of page `toPageKey`, and both pages' grids restart, as when a block is added or
 * removed; selected. Refused: a full page (`pageFull`), and its own page (`nothing`).
 */
export function moveBlockToPage(pages: readonly Page[], from: BlockRef, toPageKey: string, formatId: FormatId, template: string): PageEdit {
  const src = pages.findIndex((p) => p.pageKey === from.pageKey);
  const dest = pages.findIndex((p) => p.pageKey === toPageKey);
  const at = src < 0 ? -1 : pages[src]!.blocks.findIndex((b) => b.blockId === from.blockId);
  if (at < 0 || dest < 0 || src === dest) return refused("nothing");
  if (pages[dest]!.blocks.length >= MAX_BLOCKS_PER_PAGE) return refused("pageFull");
  const copy = pages.map((p, i) => (i === src || i === dest ? structuredClone(p) : p));
  const [block] = copy[src]!.blocks.splice(at, 1);
  copy[dest]!.blocks.push(block!);
  restartGrid(copy[src]!, formatId, template);
  restartGrid(copy[dest]!, formatId, template);
  return { ok: true, pages: copy, selection: { pageKey: toPageKey, blockId: from.blockId } };
}
