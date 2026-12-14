"use client";

import { useMemo } from "react";
import { DownloadButton } from "@/app/_components/download-button";
import { fill, it } from "@/shared/i18n/it";
import { caseDownload } from "./case-download";

/** **Scarica** on an approved case's row (owner 2026-12-14, Editor only): the case page's picker, as a row pill. */
export function CaseRowDownload({ caseId, name }: { caseId: string; name: string }) {
  const handlers = useMemo(() => caseDownload(caseId), [caseId]);
  return (
    <DownloadButton
      label={fill(it.download.caseLabel, { name })}
      title={fill(it.download.caseTitle, { name })}
      description={it.download.caseDescription}
      failedMessage={fill(it.download.failedCase, { name })}
      {...handlers}
    />
  );
}
