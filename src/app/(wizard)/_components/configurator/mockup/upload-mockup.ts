import { confirmAssetUpload, presignAssetUpload } from "@/app/(tool)/case-studies/actions";
import { confirmClientMaterialUpload, requestClientMaterialUpload } from "@/app/(tool)/clients/actions";
import { uploadFile } from "../../../_lib/upload";
import type { Subject } from "../use-document";

/**
 * A mockup PNG put in the Media (owner 2026-12-11), where the Media tab uploads: the case's
 * material, or the client's in client mode. Presigned, sent and confirmed as a dropped file is;
 * the new asset's id, or null on any failure.
 */
export async function uploadMockup(subject: Subject, file: File): Promise<string | null> {
  const contentType = "image/png";
  try {
    const presigned =
      subject.kind === "case"
        ? await presignAssetUpload({ caseId: subject.id, contentType, sizeBytes: file.size })
        : await requestClientMaterialUpload({ clientId: subject.clientId, contentType, sizeBytes: file.size });
    if (!presigned.ok) return null;
    const { assetId, url, method, headers } = presigned.value;
    await uploadFile({ url, method, headers }, file, () => {});
    const confirmed =
      subject.kind === "case"
        ? await confirmAssetUpload({ caseId: subject.id, assetId, contentType, fileName: file.name })
        : await confirmClientMaterialUpload({ clientId: subject.clientId, assetId, contentType, fileName: file.name });
    return confirmed.ok ? assetId : null;
  } catch {
    return null;
  }
}
