import type { DownloadButtonProps, DownloadPoll, DownloadStart } from "@/app/_components/download-button";
import { pollBrowserFile, startBrowserFile } from "@/app/_lib/browser-export/browser-download";
import { prepareClientExport } from "@/app/(tool)/clients/export-actions";
import { fill, it } from "@/shared/i18n/it";

/** The dialog's line for a refused pack of client `name`: no approved case, a format a part lacks, or anything else. */
export function packRefusalFor(code: string, name: string): string {
  if (code === "NOT_APPROVED") return it.download.packNotApproved;
  if (code === "FORMAT_NOT_IN_REVISION") return it.download.packFormatMissing;
  if (code === "RENDITION_NOT_READY") return it.download.renditionsNotReady;
  return fill(it.download.failedPack, { name });
}

/**
 * **Scarica** for a client's pack (Story 5.9a): the picker's handlers, as `caseDownload` for a
 * case (owner 2026-12-11: made in this browser). The ticked formats go as `formats`: one asks
 * for that format's file, two or more for one ZIP of them. `name` is the client's, for the lines.
 */
export function clientDownload(clientId: string, name: string): Required<Pick<DownloadButtonProps, "onDownload" | "onPoll">> {
  return {
    async onDownload(formats): Promise<DownloadStart> {
      const result = await prepareClientExport({ clientId, formats });
      if (!result.ok) return { kind: "refused", message: packRefusalFor(result.error.code, name) };
      return { kind: "pending", ticket: startBrowserFile(result.value) };
    },
    onPoll: async (ticket): Promise<DownloadPoll> => pollBrowserFile(ticket),
  };
}
