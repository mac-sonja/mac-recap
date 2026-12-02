// Worker entry of the generation module (Story 3.7). Only src/worker and, since AD-10 was
// amended on 2026-12-02, src/server/ai-jobs.ts (the web app's one entry for running
// `generate` jobs inline on Vercel) import this file (test/web-imports.test.ts); index.ts
// never imports it. It wires Story 3.6's narrative generator, the only importer path of the
// Anthropic SDK.
import { randomUUID } from "node:crypto";
import { getSystemActor } from "@/modules/access";
import * as caseStudy from "@/modules/case-study";
import * as collection from "@/modules/collection";
import type { JobHandler } from "@/modules/jobs";
import * as material from "@/modules/material";
import { createAnthropicClientIntroWriter } from "@/modules/generation/adapters/anthropic/client-intro-writer";
import { createAnthropicCollectionPostWriter } from "@/modules/generation/adapters/anthropic/collection-post-writer";
import { createAnthropicNarrativeGenerator } from "@/modules/generation/adapters/anthropic/narrative-generator";
import { createDocumentReader } from "@/modules/generation/adapters/documents/document-reader";
import { makeClientIntroTextSource } from "@/modules/generation/application/client-intro-text-source";
import { makeCollectionPostTextSource } from "@/modules/generation/application/collection-post-text-source";
import {
  makeGenerateHandler,
  type ClientIntroGenerateDeps,
  type CollectionPostGenerateDeps,
  type GenerateDeps,
} from "@/modules/generation/application/generate-case";
import { makeNarrativeTextSource } from "@/modules/generation/application/narrative-text-source";
import {
  clientTestTextSource,
  collectionPostTestTextSource,
  testDraftTextSource,
  type ClientTextSource,
  type CollectionPostTextSource,
  type TextSource,
} from "@/modules/generation/application/text-source";
import { getEnv } from "@/shared/env";
import { log } from "@/shared/log";

/**
 * The text source the worker uses: the AI (Story 3.6) when `ANTHROPIC_API_KEY` is set,
 * else the marked test text, so a local worker without a key still generates.
 */
export function workerTextSource(env: { ANTHROPIC_API_KEY?: string } = getEnv()): TextSource {
  const apiKey = env.ANTHROPIC_API_KEY;
  if (apiKey === undefined) {
    log.warn("ANTHROPIC_API_KEY is not set: generate writes the test text");
    return testDraftTextSource;
  }
  return makeNarrativeTextSource({
    generator: createAnthropicNarrativeGenerator({ apiKey }),
    documents: createDocumentReader(),
    readAssetBytes: material.readAssetBytes,
    getClientInfo: caseStudy.getClientInfoForCase,
  });
}

/**
 * The text source of a client intro (Story 3.9): the AI, from the client's current data and
 * its PDFs, when `ANTHROPIC_API_KEY` is set, else Story 3.11's marked test text.
 */
export function workerClientTextSource(env: { ANTHROPIC_API_KEY?: string } = getEnv()): ClientTextSource {
  const apiKey = env.ANTHROPIC_API_KEY;
  if (apiKey === undefined) {
    log.warn("ANTHROPIC_API_KEY is not set: a client intro gets the test text");
    return clientTestTextSource;
  }
  return makeClientIntroTextSource({
    writer: createAnthropicClientIntroWriter({ apiKey }),
    documents: createDocumentReader(),
    readClientFileBytes: material.readClientFileBytes,
    listClientSectors: caseStudy.listClientSectors,
  });
}

/**
 * The text source of a collection's summary post (owner, 2026-12-01): the AI, from the
 * collection's name, tags and cases' texts, when `ANTHROPIC_API_KEY` is set, else the marked
 * test text.
 */
export function workerCollectionPostTextSource(env: { ANTHROPIC_API_KEY?: string } = getEnv()): CollectionPostTextSource {
  const apiKey = env.ANTHROPIC_API_KEY;
  if (apiKey === undefined) {
    log.warn("ANTHROPIC_API_KEY is not set: a collection post gets the test text");
    return collectionPostTestTextSource;
  }
  return makeCollectionPostTextSource({ writer: createAnthropicCollectionPostWriter({ apiKey }) });
}

/** The worker's text source, chosen on the first job (the environment is read then, not at registration). */
function lazyWorkerTextSource(): TextSource {
  let chosen: TextSource | undefined;
  return { texts: (input) => (chosen ??= workerTextSource()).texts(input) };
}

/** The worker's client text source, chosen on the first intro job, the same way. */
function lazyWorkerClientTextSource(): ClientTextSource {
  let chosen: ClientTextSource | undefined;
  return { texts: (input) => (chosen ??= workerClientTextSource()).texts(input) };
}

/** The worker's collection post text source, chosen on the first post job, the same way. */
function lazyWorkerCollectionPostTextSource(): CollectionPostTextSource {
  let chosen: CollectionPostTextSource | undefined;
  return { texts: (input) => (chosen ??= workerCollectionPostTextSource()).texts(input) };
}

/**
 * The `generate` job handler, wired to the real use cases. Register it in the
 * worker as `{ generate: generateHandler() }`. `overrides` replaces single
 * dependencies (tests); `overrides.intro` replaces single intro dependencies, so the
 * intro keeps the worker's client text source unless it names its own.
 */
export function generateHandler(
  overrides: Partial<Omit<GenerateDeps, "intro" | "post">> & { intro?: Partial<ClientIntroGenerateDeps>; post?: Partial<CollectionPostGenerateDeps> } = {},
): JobHandler {
  const { intro, post, ...rest } = overrides;
  return makeGenerateHandler({
    getSystemActor,
    getCase: caseStudy.get,
    hasMaterial: material.hasMaterial,
    listGenerationAssets: material.listGenerationAssets,
    getDetailsForm: material.getDetailsForm,
    transition: caseStudy.transition,
    createWorkingRevision: caseStudy.createWorkingRevision,
    recordEvent: caseStudy.recordEvent,
    newId: randomUUID,
    textSource: lazyWorkerTextSource(),
    // Story 3.11, 3.9: a client intro's texts come from its own text source (AI or test text).
    intro: {
      getIntro: caseStudy.getClientIntroById,
      getClient: caseStudy.getClient,
      listClientAssets: caseStudy.listClientAssets,
      transitionIntro: caseStudy.transitionIntro,
      createIntroWorkingRevision: caseStudy.createIntroWorkingRevision,
      textSource: lazyWorkerClientTextSource(),
      ...intro,
    },
    // A collection's summary post: read and written through the collection module's index.
    post: {
      getSource: collection.getCollectionPostSource,
      listCaseAssets: material.listGenerationAssets,
      savePost: collection.saveCollectionPost,
      failPost: collection.failCollectionPost,
      textSource: lazyWorkerCollectionPostTextSource(),
      ...post,
    },
    ...rest,
  });
}
