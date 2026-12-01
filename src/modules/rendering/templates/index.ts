import type { ReactElement } from "react";
import type { DocumentKind, Page } from "@/modules/generation";
import { renderBrand } from "@/modules/rendering/brand/render";
import { BRAND_TEMPLATE } from "@/modules/rendering/brand/pages";
import { isFormatId, type FormatId } from "@/modules/rendering/domain/formats";
import { macCaseV1 } from "@/modules/rendering/templates/mac-case/v1";
import { macClientV1 } from "@/modules/rendering/templates/mac-client/v1";
import { macCollectionV1, MAX_THEMES, TEXT_LIMITS } from "@/modules/rendering/templates/mac-collection/v1";
import type { DefaultPage, Layout, RenderInput, TemplateContext, TemplateVersion } from "@/modules/rendering/templates/types";

/**
 * The template registry (Story 3.4): templates as versioned code under
 * `rendering/templates/{id}/v{n}/`, keyed by the ref documents store (`{id}@{version}`).
 * No template value lives in the database or can change at runtime. A published
 * version folder is immutable (`templates.test.ts` hashes it against `hashes.json`).
 */
export const templates: Readonly<Record<string, TemplateVersion>> = Object.freeze({
  [macCaseV1.ref]: macCaseV1,
  [macClientV1.ref]: macClientV1,
  [macCollectionV1.ref]: macCollectionV1,
});

/** The template a new case history is built from. */
export const CASE_TEMPLATE = macCaseV1.ref;

/** The template a new client intro is built from (Story 3.11: a placeholder until mac-client@2). */
export const CLIENT_TEMPLATE = macClientV1.ref;

/** The template a collection's summary post is built from (owner, 2026-12-01). */
export const COLLECTION_TEMPLATE = macCollectionV1.ref;

/** The longest each text of a collection's post may be, in characters (`COLLECTION_TEMPLATE`'s boxes). */
export const COLLECTION_TEXT_LIMITS = TEXT_LIMITS;
/** A collection's post has at most this many themes. */
export const COLLECTION_MAX_THEMES = MAX_THEMES;

const templateOf = (ref: string): TemplateVersion | undefined => (Object.hasOwn(templates, ref) ? templates[ref] : undefined);

const required = (ref: string): TemplateVersion => {
  const found = templateOf(ref);
  if (found === undefined) throw new Error(`template ${ref} is not in the registry`);
  return found;
};

/** A format's layouts, in order: the only layout list for generation and the configurator's Layout. */
export const layouts = (formatId: FormatId, template: string = CASE_TEMPLATE): readonly Layout[] => required(template).layouts(formatId);

/** A format's default pages, in order: the configurator's Pagine di default. */
export const defaultPages = (formatId: FormatId, template: string = CASE_TEMPLATE): readonly DefaultPage[] =>
  required(template).defaultPages(formatId);

/** A format's seven text styles. */
export const textStyles = (formatId: FormatId, template: string = CASE_TEMPLATE) => required(template).textStyles(formatId);

/**
 * The pages a new document of `kind` starts with in one format, built from `ctx`.
 * `[]` for a template or format this registry doesn't know, and for a template of the
 * other kind (a case template for a client intro, or the client template for a case).
 */
export function starterPages(template: string, kind: DocumentKind, formatId: string, ctx: TemplateContext): Page[] {
  const found = templateOf(template);
  if (found === undefined || (found.kind ?? "case_history") !== kind || !isFormatId(formatId)) return [];
  return found.starterPages(formatId, ctx);
}

/**
 * One format's pages drawn by the template's renderer (Story 3.5): a pure function of
 * the pages, asset URLs and current bound values. The same element serves the
 * configurator, the case study view, shared links and exports (`renderToStaticMarkup`).
 * `BRAND_TEMPLATE` draws MAC's own pages (Presentazione only): not a template of the
 * registry, so no document can name it. Throws for a template that isn't registered or has
 * no renderer (a bug).
 */
export function renderFormat(template: string, formatId: FormatId, input: RenderInput): ReactElement {
  if (template === BRAND_TEMPLATE) return renderBrand(formatId, input);
  const found = required(template);
  if (found.render === undefined) throw new Error(`template ${template} has no renderer`);
  return found.render(formatId, input);
}

export { CLIENT_TEMPLATE_TEXT_KEYS, COLLECTION_TEMPLATE_TEXT_KEYS, TEMPLATE_TEXT_KEYS } from "@/modules/rendering/templates/types";
export type {
  ClientTemplateTextKey,
  CollectionTemplateTextKey,
  BoundResult,
  BoundTestimonial,
  BoundValues,
  DefaultPage,
  GridArea,
  Layout,
  RenderAsset,
  RenderInput,
  RenderOptions,
  TemplateContext,
  TemplateTextKey,
  TemplateVersion,
  TextStyleSpec,
} from "@/modules/rendering/templates/types";
