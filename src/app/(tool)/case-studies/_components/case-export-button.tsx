"use client";

import { useMemo } from "react";
import { DownloadButton } from "@/app/_components/download-button";
import type { FormatId } from "@/modules/rendering";
import { fill, it } from "@/shared/i18n/it";
import { caseDownload } from "./case-download";

export interface CaseExportButtonProps {
  /** The case to export; null without the `export` permission: the dialog shows, its **Esporta** stays inactive. */
  caseId: string | null;
  name: string;
  /** The format in view, ticked when the dialog opens. */
  currentFormat?: FormatId;
}

/**
 * **Esporta** in the configurator of an Approvato case (owner 2026-11-30): the export pill and
 * dialog of a collection (Story 5.10b), wired to the case's export actions (Story 5.3).
 */
export function CaseExportButton({ caseId, name, currentFormat }: CaseExportButtonProps) {
  const handlers = useMemo(() => (caseId === null ? {} : caseDownload(caseId)), [caseId]);
  return (
    <DownloadButton
      actionLabel={it.download.collectionAction}
      label={fill(it.download.caseExportLabel, { name })}
      title={fill(it.download.caseExportTitle, { name })}
      description={it.download.caseDescription}
      failedMessage={fill(it.download.failedCase, { name })}
      {...(currentFormat === undefined ? {} : { currentFormat })}
      {...handlers}
    />
  );
}
