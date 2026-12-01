import type { Actor } from "@/modules/access";
import type { CaseStudyRevision, ListedCaseStudy } from "@/modules/case-study";
import {
  caseStudyDocumentSchema,
  collectionPostGenerateJob,
  type CaseStudyDocument,
  type CollectionPostGenerateJob,
  type CollectionPostSource,
  type CollectionPostSourceCase,
  type DocumentElement,
} from "@/modules/generation";
import { failPostInputSchema, requestPostInputSchema, savePostInputSchema, type CollectionPostStatus, type StoredCollectionPost } from "@/modules/collection/domain/post";
import { parseInput } from "@/modules/collection/domain/validation";
import type { CollectionRepository } from "@/modules/collection/ports/collection-repository";
import { log } from "@/shared/log";
import { err, ok, type AppError, type Result } from "@/shared/result";
import { z } from "zod";

/** What the post use cases read of other modules, through their public index. */
export interface CollectionPostDeps {
  collections: CollectionRepository;
  /** Every non-deleted case, any status (`case-study.list({})`). */
  listCases: () => Promise<Result<ListedCaseStudy[]>>;
  /** A case's live (approved) revision, or null (`case-study.getLiveRevision`). */
  liveRevision: (caseId: string) => Promise<Result<CaseStudyRevision | null>>;
  /** Each client's sector key by client id (`case-study.listClientIndustries`). */
  listClientIndustries: () => Promise<Result<Record<string, string | null>>>;
  /** Every client sector, `{ key, label }` (`case-study.listClientSectors`). */
  listClientSectors: () => Promise<Result<readonly { key: string; label: string }[]>>;
  /** A business line's label, as the tool shows it. */
  businessLineLabel: (line: string) => string;
  /** Enqueues a job (`jobs.enqueue`). */
  enqueue: (job: CollectionPostGenerateJob) => Promise<Result<unknown>>;
  newId: () => string;
}

/** A collection's summary post as its page reads it. */
export interface CollectionPost {
  status: CollectionPostStatus;
  /** The post's document (kind `collection_post`); null while the first one is written, or when it can't be read (logged). */
  doc: CaseStudyDocument | null;
  /** What it was written from: the collection's case ids (any order) and tags. Empty while the first one is written. */
  source: { caseIds: string[]; tags: { businessLines: string[]; industries: string[] } };
  model: string | null;
  promptVersion: string | null;
  /** Why the last job failed, when `failed`. */
  errorCode: string | null;
  requestedAt: string;
  writtenAt: string | null;
}

/** What a request returns: the collection's new version. */
export interface CollectionPostRequestWrite {
  collectionId: string;
  version: number;
}

const notFound = (collectionId: string): AppError => ({ code: "COLLECTION_NOT_FOUND", message: "No collection with this id.", details: { collectionId } });

/** A stored post's document, checked: kind `collection_post`; null (logged) when it isn't one. */
export function postDocument(stored: StoredCollectionPost | null, collectionId: string): CaseStudyDocument | null {
  if (stored === null || stored.doc === null || stored.doc === undefined) return null;
  const parsed = caseStudyDocumentSchema.safeParse(stored.doc);
  if (!parsed.success || parsed.data.kind !== "collection_post") {
    log.error("collection post document is not readable", { collectionId });
    return null;
  }
  return parsed.data;
}

/** Text styles as the AI reads where a text sits. */
const STYLE_NAMES: Readonly<Record<string, string>> = {
  xl: "Titolo",
  title: "Titolo",
  sub: "Sottotitolo",
  text: "Testo",
  quote: "Citazione",
  num: "Numero",
};

/** Blocks whose words are the template's own (the same on every carousel), not the case's. */
const FIXED_BLOCKS = new Set(["Chiusura"]);

/**
 * The free texts of a case's approved revision, from every format (Presentazione first), each
 * once, with where it sits ("Sfida · Titolo"): its own words, never a client or case field, and
 * no label or the template's fixed closing.
 */
export function caseFreeTexts(doc: CaseStudyDocument): { label: string; text: string }[] {
  const out: { label: string; text: string }[] = [];
  const seen = new Set<string>();
  const formats = Object.keys(doc.formats).sort((a, b) => (a.startsWith("presentazione") ? -1 : b.startsWith("presentazione") ? 1 : 0));
  const walk = (elements: readonly DocumentElement[], block: string) => {
    for (const el of elements) {
      if (el.type === "text_group" || el.type === "row") walk(el.items, block);
      if (el.type !== "text" || el.text === undefined || el.binding !== undefined || el.bindings !== undefined || el.style === "lab") continue;
      const text = el.text.trim();
      if (text === "" || seen.has(text)) continue;
      seen.add(text);
      out.push({ label: `${block} · ${STYLE_NAMES[el.style] ?? "Testo"}`, text });
    }
  };
  for (const formatId of formats) {
    for (const page of doc.formats[formatId]!.pages) {
      for (const block of page.blocks) if (!FIXED_BLOCKS.has(block.name)) walk(block.elements, block.name);
    }
  }
  return out;
}

export function makeCollectionPostUseCases(deps: CollectionPostDeps) {
  const { collections } = deps;

  /** Asks for a new post as `actor`; queues its job. A job that can't be queued leaves the post failed (logged): the page offers **Riprova**. */
  async function request(actor: Actor, collectionId: string, expectedVersion: number): Promise<Result<CollectionPostRequestWrite>> {
    const requestId = deps.newId().toLowerCase();
    const requested = await collections.requestPost(collectionId, expectedVersion, requestId, actor.id);
    if (!requested.ok) return requested;
    let queued: Result<unknown>;
    try {
      queued = await deps.enqueue(collectionPostGenerateJob(collectionId, requestId));
    } catch {
      queued = err({ code: "ENQUEUE_FAILED", message: "The job could not be queued." });
    }
    if (!queued.ok) {
      log.error(`collection post job not queued: ${queued.error.code}`, { collectionId });
      const failed = await collections.failPost(collectionId, requestId, "ENQUEUE_FAILED", actor.id);
      if (!failed.ok) log.error(`collection post not marked failed: ${failed.error.code}`, { collectionId });
    }
    return ok({ collectionId, version: requested.value });
  }

  return {
    request,

    /**
     * **Rigenera post** and **Riprova**: input `{ collectionId, expectedVersion }`, a
     * compare-and-set on the collection's version. The post becomes `generating`, its text edits
     * go, and its job is queued. `INVALID_INPUT`, `COLLECTION_NOT_FOUND`, `STALE_COLLECTION`.
     */
    async requestPost(actor: Actor, input: unknown): Promise<Result<CollectionPostRequestWrite>> {
      const parsed = parseInput(requestPostInputSchema, input);
      if (!parsed.ok) return parsed;
      return request(actor, parsed.value.collectionId, parsed.value.expectedVersion);
    },

    /** The collection's post, or null when it has none yet. `COLLECTION_NOT_FOUND` for a malformed id. */
    async getPost(collectionId: unknown): Promise<Result<CollectionPost | null>> {
      const id = z.uuid().safeParse(collectionId);
      if (!id.success) return err(notFound(String(collectionId)));
      const key = id.data.toLowerCase();
      const stored = await collections.post(key);
      if (!stored.ok) return stored;
      if (stored.value === null) return ok(null);
      const s = stored.value;
      const doc = postDocument(s, key);
      // A ready post whose document can't be read shows as failed: Riprova writes a new one.
      const status: CollectionPostStatus = s.status === "ready" && doc === null ? "failed" : s.status;
      return ok({
        status,
        doc,
        source: { caseIds: s.caseIds, tags: s.tags },
        model: s.model,
        promptVersion: s.promptVersion,
        errorCode: s.errorCode,
        requestedAt: s.requestedAt,
        writtenAt: s.writtenAt,
      });
    },

    /**
     * What the post is written from (the worker): the collection's name, its tags (keys and
     * labels), every case now, and each case with an approved revision with its client's name and
     * sector, its business lines and its revision's free texts. Text only. `COLLECTION_NOT_FOUND`.
     */
    async getSource(collectionId: unknown): Promise<Result<CollectionPostSource>> {
      const id = z.uuid().safeParse(collectionId);
      if (!id.success) return err(notFound(String(collectionId)));
      const key = id.data.toLowerCase();
      const found = await collections.find(key);
      if (!found.ok) return found;
      if (found.value === null) return err(notFound(key));
      const [listed, industries, sectors] = await Promise.all([deps.listCases(), deps.listClientIndustries(), deps.listClientSectors()]);
      if (!listed.ok) return listed;
      if (!industries.ok) return industries;
      if (!sectors.ok) return sectors;
      const byId = new Map(listed.value.map((c) => [c.id.toLowerCase(), c]));
      const live = found.value.caseIds.flatMap((caseId) => byId.get(caseId.toLowerCase()) ?? []);
      const sectorLabel = (sector: string | null | undefined) => (sector == null ? null : (sectors.value.find((s) => s.key === sector)?.label ?? null));
      const cases: CollectionPostSourceCase[] = [];
      for (const c of live) {
        if (c.status !== "approved") continue;
        const revision = await deps.liveRevision(c.id);
        if (!revision.ok) return revision;
        if (revision.value === null) continue;
        cases.push({
          caseId: c.id.toLowerCase(),
          clientName: c.client.name,
          clientSector: sectorLabel(industries.value[c.client.id] ?? industries.value[c.client.id.toLowerCase()]),
          businessLines: c.businessLines.map(deps.businessLineLabel),
          texts: caseFreeTexts(revision.value.doc),
        });
      }
      const { tags } = found.value;
      return ok({
        collectionId: key,
        name: found.value.name,
        tags: { businessLines: [...tags.businessLines], industries: [...tags.industries] },
        tagLabels: { businessLines: tags.businessLines.map(deps.businessLineLabel), industries: tags.industries.map((k) => sectorLabel(k) ?? k) },
        caseIds: live.map((c) => c.id.toLowerCase()),
        cases,
      });
    },

    /**
     * Writes the post of a request (the worker): input `{ collectionId, requestId, doc, caseIds,
     * tags, model, promptVersion }`, the document a `collection_post` one. `INVALID_INPUT`,
     * `COLLECTION_NOT_FOUND`, `STALE_POST` (a newer request took its place: nothing written).
     */
    async savePost(actor: Actor, input: unknown): Promise<Result<void>> {
      const parsed = parseInput(savePostInputSchema, input);
      if (!parsed.ok) return parsed;
      const doc = caseStudyDocumentSchema.safeParse(parsed.value.doc);
      if (!doc.success || doc.data.kind !== "collection_post") return err({ code: "INVALID_INPUT", message: "Invalid or missing: doc.", details: { fields: ["doc"] } });
      const { collectionId, requestId, caseIds, tags, model, promptVersion } = parsed.value;
      return collections.savePost(collectionId, { requestId, doc: doc.data, caseIds, tags, model, promptVersion }, actor.id);
    },

    /** Marks the post of a request failed (the worker): input `{ collectionId, requestId, code }`. `INVALID_INPUT`. */
    async failPost(actor: Actor, input: unknown): Promise<Result<void>> {
      const parsed = parseInput(failPostInputSchema, input);
      if (!parsed.ok) return parsed;
      const { collectionId, requestId, code } = parsed.value;
      return collections.failPost(collectionId, requestId, code, actor.id);
    },
  };
}

export type CollectionPostUseCases = ReturnType<typeof makeCollectionPostUseCases>;
