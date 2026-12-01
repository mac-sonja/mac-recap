import { CURRENT_SCHEMA_VERSION, type CaseStudyDocument } from "@/modules/generation/domain/document";
import { excerpt, marked } from "@/modules/generation/application/test-draft";
import {
  COLLECTION_POST_LIMITS,
  COLLECTION_POST_MAX_THEMES,
  type CollectionPostTexts,
} from "@/modules/generation/ports/collection-post-writer";
import { COLLECTION_TEMPLATE, FORMAT_IDS, starterPages, type CollectionTemplateTextKey, type TemplateContext } from "@/modules/rendering";

/**
 * A collection's summary post (owner, 2026-12-01): built from the `mac-collection@1` template's
 * pages, filled with the post's texts and images. Pure: no I/O, no LLM.
 */

/** One available case of a collection, as the post is written from it (text only), with its images for the layout. */
export interface CollectionPostSourceCase {
  caseId: string;
  clientName: string;
  /** The client's sector label, or null. */
  clientSector: string | null;
  /** The case's business lines, as labels. */
  businessLines: readonly string[];
  /** The free texts of its approved revision, each with where it sits (e.g. "Sfida · Titolo"). */
  texts: readonly { label: string; text: string }[];
}

/** What a collection's post is written from, read through the collection module's index (by the worker). */
export interface CollectionPostSource {
  collectionId: string;
  name: string;
  /** The collection's tags as keys (recorded with the post: what it was written from). */
  tags: { businessLines: readonly string[]; industries: readonly string[] };
  /** The same tags as labels (what the AI reads). */
  tagLabels: { businessLines: readonly string[]; industries: readonly string[] };
  /** Every case of the collection now, in order (recorded with the post: what it was written from). */
  caseIds: readonly string[];
  /** The cases with an approved revision, in the collection's order: what the post tells. */
  cases: readonly CollectionPostSourceCase[];
}

/** The post's test text (no `ANTHROPIC_API_KEY`): marked "[bozza di prova]", from the collection's name, tags and clients. */
export function collectionPostTestTexts(source: CollectionPostSource): CollectionPostTexts {
  const l = COLLECTION_POST_LIMITS;
  const clients = [...new Set(source.cases.map((c) => c.clientName))];
  const labels = [...source.tagLabels.businessLines, ...source.tagLabels.industries];
  // A collection has at least one business line and one industry: two themes at least.
  const themeLabels = (labels.length >= 2 ? labels : [...labels, "Progetti"]).slice(0, COLLECTION_POST_MAX_THEMES);
  const named = clients.length === 0 ? "i nostri clienti" : clients.join(", ");
  return {
    title: excerpt(marked(source.name), l.title),
    subtitle: excerpt(marked(`Una raccolta di ${source.cases.length === 1 ? "1 progetto" : `${source.cases.length} progetti`}.`), l.subtitle),
    themes: themeLabels.map((label) => ({
      label: excerpt(label, l.themeLabel),
      head: excerpt(marked(label), l.themeHead),
      body: excerpt(marked(`Qui va cosa ha fatto MAC in ${label}, con ${named}.`), l.themeBody),
    })),
  };
}

/** The template's keys filled from the post's texts (a theme past the third is dropped). */
function templateTexts(texts: CollectionPostTexts): Partial<Record<CollectionTemplateTextKey, string>> {
  const out: Partial<Record<CollectionTemplateTextKey, string>> = { title: texts.title, subtitle: texts.subtitle };
  texts.themes.slice(0, COLLECTION_POST_MAX_THEMES).forEach((theme, i) => {
    const n = (i + 1) as 1 | 2 | 3;
    out[`theme${n}Label`] = theme.label;
    out[`theme${n}Head`] = theme.head;
    out[`theme${n}Body`] = theme.body;
  });
  return out;
}

/**
 * The post's document (kind `collection_post`, template `mac-collection@1`) in every registry
 * format: Carosello cover, themes and closing; Video intro; no Presentazione page. `images`: the
 * images chosen in code, in the collection's order (the cover uses the first, the animation up
 * to five).
 */
export function buildCollectionPostDocument(input: { texts: CollectionPostTexts; images: readonly string[]; newId: () => string }): CaseStudyDocument {
  const ctx: TemplateContext = { newId: input.newId, texts: templateTexts(input.texts), images: input.images, resultRows: 0, hasTestimonial: false };
  const formats = Object.fromEntries(FORMAT_IDS.map((formatId) => [formatId, { pages: starterPages(COLLECTION_TEMPLATE, "collection_post", formatId, ctx) }]));
  return { schemaVersion: CURRENT_SCHEMA_VERSION, kind: "collection_post", template: COLLECTION_TEMPLATE, formats };
}

/** The most images a post shows (the Video animation's). */
export const COLLECTION_POST_IMAGES = 5;

/**
 * The post's images, chosen in code (never by the AI): each case's first favourite image, else
 * its first image, in the collection's order, at most five. Each case's live images come oldest
 * first, with the favourite flag.
 */
export function chooseCollectionPostImages(cases: readonly { caseId: string; images: readonly { id: string; isFavourite: boolean }[] }[]): string[] {
  const out: string[] = [];
  for (const c of cases) {
    if (out.length >= COLLECTION_POST_IMAGES) break;
    const pick = c.images.find((a) => a.isFavourite) ?? c.images[0];
    if (pick !== undefined && !out.includes(pick.id)) out.push(pick.id);
  }
  return out;
}
