import { z } from "zod";
import type { AllowedContentType } from "@/modules/material/domain/files";
import { parseInput } from "@/modules/material/domain/validation";
import { log } from "@/shared/log";
import { err, ok, type Result } from "@/shared/result";
import { storageNotConfigured, type MaterialDeps } from "./deps";

/** Where a case file and its renditions are stored: built in adapters, handed in. */
export interface CaseFileKeys {
  original(caseId: string, assetId: string, contentType: AllowedContentType): string;
  rendition(caseId: string, assetId: string, specHash: string, ext: "webp" | "mp4"): string;
}

/** One copied file, as `duplicate_case_study` takes it: its source id, its new id and the new keys. */
export interface CopiedCaseFile {
  from: string;
  to: string;
  s3Key: string;
  renditions: { specHash: string; path: string }[];
}

const copyCaseFilesInputSchema = z.object({ fromCaseId: z.uuid(), toCaseId: z.uuid() }).refine((v) => v.fromCaseId !== v.toCaseId);

/**
 * Duplica (owner 2026-11-30): copies every live file of case `fromCaseId` (its original and
 * each rendition) in storage under case `toCaseId`, each with a new asset id. Writes no rows:
 * `duplicate_case_study` creates them from the returned list in one transaction. A file whose
 * original can't be copied fails the whole call (`STORAGE_FAILED`); a rendition that can't is
 * only left out (the copy's file shows its original until the backfill remakes it). Objects
 * already copied stay when a later one fails (nothing references them). The caller has
 * already authorized `create case`.
 */
export function makeCopyCaseFiles({ assets, renditions, storage, newId, keys }: Pick<MaterialDeps, "assets" | "renditions" | "storage" | "newId"> & { keys: CaseFileKeys }) {
  return async function copyCaseFiles(input: unknown): Promise<Result<CopiedCaseFile[]>> {
    const parsed = parseInput(copyCaseFilesInputSchema, input);
    if (!parsed.ok) return parsed;
    const { fromCaseId, toCaseId } = parsed.value;
    if (storage === null) return storageNotConfigured();

    const live = await assets.listLive(fromCaseId);
    if (!live.ok) return live;
    const ids = live.value.map((asset) => asset.id);
    const made = new Map<string, { specHash: string; path: string }[]>();
    for (const assetId of ids) {
      const listed = await renditions.listForAsset(assetId);
      if (!listed.ok) return listed;
      made.set(assetId, listed.value.map((r) => ({ specHash: r.specHash, path: r.path })));
    }

    const copied: CopiedCaseFile[] = [];
    for (const asset of live.value) {
      const to = newId();
      const s3Key = keys.original(toCaseId, to, asset.contentType);
      const original = await storage.copy(keys.original(fromCaseId, asset.id, asset.contentType), s3Key);
      if (!original.ok) return err({ code: "STORAGE_FAILED", message: "Could not copy the case's files." });
      const copiedRenditions: { specHash: string; path: string }[] = [];
      for (const rendition of made.get(asset.id) ?? []) {
        const ext = rendition.path.endsWith(".mp4") ? "mp4" : "webp";
        const path = keys.rendition(toCaseId, to, rendition.specHash, ext);
        const done = await storage.copy(rendition.path, path);
        if (done.ok) copiedRenditions.push({ specHash: rendition.specHash, path });
        else log.warn("rendition not copied: left for the backfill", { caseId: toCaseId });
      }
      copied.push({ from: asset.id, to, s3Key, renditions: copiedRenditions });
    }
    return ok(copied);
  };
}
