import { z } from "zod";
import type { AllowedContentType } from "@/modules/material/domain/files";
import { RENDITION_URL_TTL_SECONDS } from "@/modules/material/domain/rendition";
import { parseInput } from "@/modules/material/domain/validation";
import type { ObjectStorage } from "@/modules/material/ports/object-storage";
import { err, ok, type Result } from "@/shared/result";
import type { ClientFiles } from "./client-renditions";
import { storageNotConfigured, type MaterialDeps } from "./deps";

const inputSchema = z.object({ assetId: z.uuid() });

/** A signed link to a video's original upload (mp4/mov): what renders it before its display copy exists. */
export interface VideoOriginalLink {
  url: string;
}

const notFound = (assetId: string) => err({ code: "NOT_FOUND", message: "No such file.", details: { assetId } });

async function sign(storage: Pick<ObjectStorage, "presignKeys">, key: string): Promise<Result<VideoOriginalLink>> {
  const signed = await storage.presignKeys([key], RENDITION_URL_TTL_SECONDS);
  if (!signed.ok) return signed;
  const url = signed.value[0];
  if (url === null || url === undefined) return err({ code: "STORAGE_FAILED", message: "Could not prepare the file link." });
  return ok({ url });
}

/**
 * A signed GET (15 minutes, as renditions) for the original upload of a live video of a
 * live case: `{ url }`. Only for rendering a video whose `video.display` copy is not ready
 * (no worker). Errors: `INVALID_INPUT`, `NOT_FOUND` (no such asset, a soft-deleted one,
 * one that is not a video, or one whose case is soft-deleted), `STORAGE_NOT_CONFIGURED`,
 * the lookup and signing errors. Reads only. The caller has already authorized access to the case.
 */
export function makeGetVideoOriginal(
  { assets, storage, cases }: Pick<MaterialDeps, "assets" | "cases"> & { storage: Pick<ObjectStorage, "presignKeys"> | null },
  originalKey: (asset: { caseId: string; id: string; contentType: AllowedContentType }) => string,
) {
  return async function getVideoOriginal(assetId: unknown): Promise<Result<VideoOriginalLink>> {
    const parsed = parseInput(inputSchema, { assetId });
    if (!parsed.ok) return parsed;
    if (storage === null) return storageNotConfigured();

    const found = await assets.getById(parsed.value.assetId);
    if (!found.ok) return found;
    const asset = found.value;
    if (asset === null || asset.deletedAt !== null || asset.kind !== "video") return notFound(parsed.value.assetId);
    const liveCase = await cases.get(asset.caseId);
    if (!liveCase.ok) return liveCase.error.code === "NOT_FOUND" ? notFound(asset.id) : liveCase;

    return sign(storage, originalKey(asset));
  };
}

/**
 * A signed GET (15 minutes) for the original upload of a live client video: `{ url }`, as
 * `getVideoOriginal` for case files. Errors: `INVALID_INPUT`, `NOT_FOUND` (no such file, a
 * removed one, one of a deleted client, or one that is not a video), `STORAGE_NOT_CONFIGURED`,
 * the lookup and signing errors. Reads only. The caller has already authorized access.
 */
export function makeGetClientVideoOriginal(
  { files, storage }: { files: ClientFiles; storage: Pick<ObjectStorage, "presignKeys"> | null },
  originalKey: (file: { clientId: string; id: string; contentType: AllowedContentType }) => string,
) {
  return async function getClientVideoOriginal(assetId: unknown): Promise<Result<VideoOriginalLink>> {
    const parsed = parseInput(inputSchema, { assetId });
    if (!parsed.ok) return parsed;
    if (storage === null) return storageNotConfigured();

    const found = await files.get(parsed.value.assetId);
    if (!found.ok) return found;
    const file = found.value;
    if (file === null || file.deletedAt !== null || file.kind !== "video") return notFound(parsed.value.assetId);

    return sign(storage, originalKey(file));
  };
}
