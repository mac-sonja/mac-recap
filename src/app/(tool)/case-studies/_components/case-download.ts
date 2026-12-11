import type { DownloadButtonProps, DownloadPoll, DownloadStart } from "@/app/_components/download-button";
import { pollBrowserFile, startBrowserFile } from "@/app/_lib/browser-export/browser-download";
import { prepareCaseExport } from "@/app/(tool)/case-studies/export-actions";
import { it } from "@/shared/i18n/it";

/** The dialog's line for a refused request: no approved version, a format it lacks, or anything else. */
function refusalFor(code: string): string {
  if (code === "NOT_APPROVED") return it.download.notApproved;
  if (code === "FORMAT_NOT_IN_REVISION") return it.download.formatMissing;
  if (code === "RENDITION_NOT_READY") return it.download.renditionsNotReady;
  return it.download.failed;
}

/**
 * **Scarica** for one approved case (Story 5.3): the picker's handlers. The ticked formats go
 * as `formats` (Story 5.4): one asks for that format's file, two or more for one ZIP of them.
 * Owner 2026-12-11: the file is made in this browser (no worker): the server checks and
 * prepares the pages, then the dialog closes and the pill works while they are drawn; the
 * poll answers from the browser.
 */
export function caseDownload(caseId: string): Required<Pick<DownloadButtonProps, "onDownload" | "onPoll">> {
  return {
    async onDownload(formats): Promise<DownloadStart> {
      const result = await prepareCaseExport({ caseId, formats });
      if (!result.ok) return { kind: "refused", message: refusalFor(result.error.code) };
      return { kind: "pending", ticket: startBrowserFile(result.value) };
    },
    onPoll: async (ticket): Promise<DownloadPoll> => pollBrowserFile(ticket),
  };
}
