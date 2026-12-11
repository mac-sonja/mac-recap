import { confirmAssetUpload, presignAssetUpload } from "@/app/(tool)/case-studies/actions";
import { confirmClientMaterialUpload, requestClientMaterialUpload } from "@/app/(tool)/clients/actions";
import { uploadFile } from "../../../_lib/upload";
import type { Subject } from "../use-document";

/**
 * A mockup PNG put in the Media (owner 2026-12-11), where the Media tab uploads: the case's
 * material, or the client's in client mode. Presigned, sent and confirmed as a dropped file is;
 * the new asset's id, "full" when the Media are at their file limit (20 a case, 3 a client), or
 * null on any other failure.
 */
export async function uploadMockup(subject: Subject, file: File): Promise<string | "full" | null> {
  const contentType = "image/png";
  try {
    const presigned =
      subject.kind === "case"
        ? await presignAssetUpload({ caseId: subject.id, contentType, sizeBytes: file.size })
        : await requestClientMaterialUpload({ clientId: subject.clientId, contentType, sizeBytes: file.size });
    if (!presigned.ok) return isFull(presigned.error.code) ? "full" : null;
    const { assetId, url, method, headers } = presigned.value;
    await uploadFile({ url, method, headers }, file, () => {});
    const confirmed =
      subject.kind === "case"
        ? await confirmAssetUpload({ caseId: subject.id, assetId, contentType, fileName: file.name })
        : await confirmClientMaterialUpload({ clientId: subject.clientId, assetId, contentType, fileName: file.name });
    if (!confirmed.ok) return isFull(confirmed.error.code) ? "full" : null;
    return assetId;
  } catch {
    return null;
  }
}

/** The case's and the client's file-limit refusals. */
function isFull(code: string): boolean {
  return code === "FILE_LIMIT_REACHED" || code === "CLIENT_MATERIAL_LIMIT";
}
