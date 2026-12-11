import type { DownloadButtonProps, DownloadPoll, DownloadStart } from "@/app/_components/download-button";
import { pollBrowserFile, startBrowserFile } from "@/app/_lib/browser-export/browser-download";
import { prepareCollectionExport } from "@/app/(wizard)/collections/[collectionId]/actions";
import { fill, it } from "@/shared/i18n/it";

/** The dialog's line for a refused export of collection `name`: no available case, a format a part lacks, too many parts, a change since, its post not ready (Carosello alone), or anything else. */
export function collectionRefusalFor(code: string, name: string): string {
  if (code === "NOT_APPROVED") return it.download.collectionNotApproved;
  if (code === "FORMAT_NOT_IN_REVISION") return it.download.collectionFormatMissing;
  if (code === "EXPORT_TOO_LARGE") return it.download.collectionTooLarge;
  if (code === "EXPORT_STALE") return it.download.collectionStale;
  if (code === "POST_NOT_READY") return it.download.collectionPostNotReady;
  if (code === "RENDITION_NOT_READY") return it.download.renditionsNotReady;
  return fill(it.download.failedCollection, { name });
}

/**
 * **Esporta** on a collection (Story 5.10b): the picker's handlers, as `clientDownload` for a
 * client's pack (owner 2026-12-11: made in this browser). The ticked formats go as `formats`:
 * one asks for that format's file, two or more for one ZIP of them. `name` is the collection's,
 * for the lines. A file made without Carosello, whose post isn't ready yet, comes with a note
 * the dialog shows.
 */
export function collectionDownload(collectionId: string, name: string): Required<Pick<DownloadButtonProps, "onDownload" | "onPoll">> {
  return {
    async onDownload(formats): Promise<DownloadStart> {
      const result = await prepareCollectionExport({ collectionId, formats });
      if (!result.ok) return { kind: "refused", message: collectionRefusalFor(result.error.code, name) };
      // Carosello left out of a file with other formats: its post isn't ready yet (owner, 2026-12-01).
      const note = result.value.leftOut?.includes("carosello_1_1") === true ? { note: it.download.collectionCaroselloLeftOut } : {};
      return { kind: "pending", ticket: startBrowserFile(result.value), ...note };
    },
    onPoll: async (ticket): Promise<DownloadPoll> => pollBrowserFile(ticket),
  };
}
