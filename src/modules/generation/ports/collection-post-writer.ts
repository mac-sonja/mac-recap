import { COLLECTION_TEXT_LIMITS } from "@/modules/rendering";
import type { Result } from "@/shared/result";

/**
 * The longest each text of a collection's post may be, in characters with spaces: the
 * `mac-collection@1` template's own limits (its smallest box per text, in Carosello and Video).
 */
export const COLLECTION_POST_LIMITS = Object.freeze({
  title: COLLECTION_TEXT_LIMITS.title,
  subtitle: COLLECTION_TEXT_LIMITS.subtitle,
  themeLabel: COLLECTION_TEXT_LIMITS.theme1Label,
  themeHead: COLLECTION_TEXT_LIMITS.theme1Head,
  themeBody: COLLECTION_TEXT_LIMITS.theme1Body,
});

/** A post has 2–3 themes (owner, 2026-12-01). */
export const COLLECTION_POST_MIN_THEMES = 2;
export const COLLECTION_POST_MAX_THEMES = 3;

/** One case of the collection as the writer reads it: text only, no image or file. */
export interface CollectionPostCase {
  clientName: string;
  /** The client's sector label, or null. */
  clientSector: string | null;
  /** The case's business lines, as labels. */
  businessLines: readonly string[];
  /** The free texts of its approved revision (title, subtitle, challenge, idea, output…), each with where it sits. */
  texts: readonly { label: string; text: string }[];
}

/** What the collection post writer reads: the collection's name and tag labels, and its available cases. */
export interface CollectionPostRequest {
  /** The language (NFR13); Italian only for now (owner, 2026-10-27). */
  locale: "it";
  collection: {
    name: string;
    /** The collection's business lines (deliverable types), as labels. */
    businessLines: readonly string[];
    /** The collection's industries (sectors), as labels. */
    industries: readonly string[];
  };
  cases: readonly CollectionPostCase[];
}

/** One theme of the post: the service or sector it is about, a head and a body. */
export interface CollectionPostTheme {
  label: string;
  head: string;
  body: string;
}

/** The post's texts. */
export interface CollectionPostTexts {
  title: string;
  subtitle: string;
  /** 2–3 themes. */
  themes: CollectionPostTheme[];
}

/** The writer's answer: the texts, and what to record with the post. */
export interface CollectionPostResult {
  texts: CollectionPostTexts;
  model: string;
  fellBack: boolean;
  promptVersion: string;
}

/**
 * Writes a collection's summary post. Implemented by
 * `adapters/anthropic/collection-post-writer.ts`, wired only in the worker. Errors as the
 * narrative generator's: `LLM_REFUSAL`, `LLM_REQUEST_REJECTED` (not retryable),
 * `LLM_UNAVAILABLE`, `LLM_OUTPUT_INVALID`, `LLM_TRUNCATED` (retryable).
 */
export interface CollectionPostWriter {
  write(request: CollectionPostRequest): Promise<Result<CollectionPostResult>>;
}
