import type { CollectionPostSource } from "@/modules/generation/application/collection-post-draft";
import type { CollectionPostTextSource, TextSourceError } from "@/modules/generation/application/text-source";
import { MAX_TEXT_CHARS } from "@/modules/generation/domain/document";
import {
  COLLECTION_POST_LIMITS,
  COLLECTION_POST_MAX_THEMES,
  COLLECTION_POST_MIN_THEMES,
  type CollectionPostRequest,
  type CollectionPostTexts,
  type CollectionPostWriter,
} from "@/modules/generation/ports/collection-post-writer";
import { log } from "@/shared/log";
import { err, ok, type AppError, type Result } from "@/shared/result";

const fail = (code: Uppercase<string>, message: string, retryable: boolean): Result<never, TextSourceError> => err({ code, message, retryable });

/** Errors the job must not retry: the same request would fail the same way. */
const FINAL_CODES = new Set(["LLM_REFUSAL", "LLM_REQUEST_REJECTED"]);

/** How much of each case the AI reads: its texts, each cut to this many characters, and at most this many of them. */
export const MAX_CASE_TEXT_CHARS = 600;
export const MAX_CASE_TEXTS = 12;

const length = (text: string) => Array.from(text).length;
const cut = (text: string, max: number) => (length(text) <= max ? text : `${Array.from(text).slice(0, max - 1).join("").trimEnd()}…`);

/** The request: the collection's name and tag labels, and each available case's client, sector, services and texts (text only). */
export function collectionPostRequest(source: CollectionPostSource): CollectionPostRequest {
  return {
    locale: "it",
    collection: { name: source.name, businessLines: source.tagLabels.businessLines, industries: source.tagLabels.industries },
    cases: source.cases.map((c) => ({
      clientName: c.clientName,
      clientSector: c.clientSector,
      businessLines: c.businessLines,
      texts: c.texts.slice(0, MAX_CASE_TEXTS).map((t) => ({ label: t.label, text: cut(t.text.replace(/\s+/g, " ").trim(), MAX_CASE_TEXT_CHARS) })),
    })),
  };
}

/** The AI's texts, checked: 2–3 themes, no text empty or over its limit. Else `LLM_OUTPUT_INVALID` (retryable). */
function checked(texts: CollectionPostTexts): Result<CollectionPostTexts, TextSourceError> {
  const l = COLLECTION_POST_LIMITS;
  const trimmed: CollectionPostTexts = {
    title: texts.title.trim(),
    subtitle: texts.subtitle.trim(),
    themes: texts.themes.map((t) => ({ label: t.label.trim(), head: t.head.trim(), body: t.body.trim() })),
  };
  if (trimmed.themes.length < COLLECTION_POST_MIN_THEMES || trimmed.themes.length > COLLECTION_POST_MAX_THEMES) {
    return fail("LLM_OUTPUT_INVALID", "The AI wrote too few or too many themes.", true);
  }
  const all: [string, number][] = [
    [trimmed.title, l.title],
    [trimmed.subtitle, l.subtitle],
    ...trimmed.themes.flatMap((t): [string, number][] => [
      [t.label, l.themeLabel],
      [t.head, l.themeHead],
      [t.body, l.themeBody],
    ]),
  ];
  if (all.some(([text, max]) => text === "" || length(text) > Math.min(max, MAX_TEXT_CHARS))) {
    return fail("LLM_OUTPUT_INVALID", "The AI wrote an empty or too long text.", true);
  }
  return ok(trimmed);
}

/**
 * The collection post's AI text source: sends the collection's name and tag labels and each
 * available case's text (no image or file) to the writer, and checks the theme count and every
 * length. Failures keep the writer's code; refusals and rejected requests are final. A
 * collection with no available case fails for good (`NO_AVAILABLE_CASE`). Logs ids, codes and
 * sizes only.
 */
export function makeCollectionPostTextSource(deps: { writer: CollectionPostWriter }): CollectionPostTextSource {
  return {
    async texts(source) {
      const { collectionId } = source;
      if (source.cases.length === 0) return fail("NO_AVAILABLE_CASE", "The collection has no case with an approved revision.", false);
      const request = collectionPostRequest(source);
      log.info(`generate asks the AI for a collection post: ${request.cases.length} cases`, { collectionId });
      const written = await deps.writer.write(request);
      if (!written.ok) {
        const e: AppError = written.error;
        return fail(e.code, e.message, !FINAL_CODES.has(e.code));
      }
      const texts = checked(written.value.texts);
      if (!texts.ok) {
        log.warn(`generate refuses the AI's collection post: ${texts.error.code}`, { collectionId });
        return texts;
      }
      return ok({ texts: texts.value, meta: { model: written.value.model, fellBack: written.value.fellBack, promptVersion: written.value.promptVersion } });
    },
  };
}
