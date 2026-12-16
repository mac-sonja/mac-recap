"use client";

import { Loader2, Share2 } from "lucide-react";
import { useMemo } from "react";
import { PRESSABLE, ROW_PILL } from "@/app/_components/button-styles";
import { DownloadButton } from "@/app/_components/download-button";
import { ShareLinkPanel } from "@/app/(tool)/case-studies/_components/case-share-button";
import type { FormatId } from "@/modules/rendering";
import { fill, it } from "@/shared/i18n/it";
import { cn } from "@/shared/utils";
import { collectionDownload } from "./collection-download";

export interface CollectionExportButtonProps {
  collectionId: string;
  name: string;
  /** The collection's cases with an approved revision: shown only with one or more. */
  availableCount: number;
  /** Its "Non disponibile" cases, left out of the file: the dialog says so. */
  unavailableCount: number;
  /** The format in view, ticked when the dialog opens. */
  currentFormat?: FormatId;
  /** Before the dialog opens: false (or a promise of it) keeps it closed (unsaved changes not saved). */
  onBeforeOpen?: () => boolean | Promise<boolean>;
  /**
   * `download`: **Scarica**, as on a case (a Raccolte row, the detail page; owner 2026-12-14);
   * `export` (default): **Esporta**, in the editor's top bar. The dialog is the same.
   */
  wording?: "export" | "download";
  /** `action`: as tall as the primary button beside it (the detail page's header); `row` (default). */
  size?: "row" | "action";
  /**
   * Owner 2026-12-16: an approved raccolta, for a role that may `create link`. The pill reads
   * **Condividi** and the popup has two tabs, **Scarica** and **Condividi link** (its
   * Presentazione's link), as on an approved case. Without it, the pill is Scarica alone.
   */
  share?: boolean;
}

/**
 * **Esporta** on a collection (Story 5.10b), in its top bar: the export dialog of a case and a
 * client pack, wired to the collection. Nothing without an available case. When cases are left
 * out because they are "Non disponibile", the dialog says how many.
 */
export function CollectionExportButton({
  collectionId,
  name,
  availableCount,
  unavailableCount,
  currentFormat,
  onBeforeOpen,
  wording = "export",
  size = "row",
  share = false,
}: CollectionExportButtonProps) {
  const download = wording === "download";
  const handlers = useMemo(() => collectionDownload(collectionId, name), [collectionId, name]);
  if (availableCount < 1) return null;
  return (
    <DownloadButton
      actionLabel={download ? it.download.action : it.download.collectionAction}
      label={fill(download ? it.download.collectionDownloadLabel : it.download.collectionLabel, { name })}
      size={size}
      title={fill(it.download.collectionTitle, { name })}
      description={availableCount === 1 ? it.download.collectionDescriptionOne : fill(it.download.collectionDescription, { n: availableCount })}
      onDownload={handlers.onDownload}
      onPoll={handlers.onPoll}
      failedMessage={fill(it.download.failedCollection, { name })}
      {...(currentFormat === undefined ? {} : { currentFormat })}
      {...(onBeforeOpen === undefined ? {} : { onBeforeOpen })}
      {...(unavailableCount > 0 ? { note: fill(it.download.collectionUnavailable, { n: unavailableCount }) } : {})}
      {...(share
        ? {
            title: fill(it.share.collectionLabel, { name }),
            linkTab: { label: it.share.linkTab, description: it.share.collectionDescription, content: <ShareLinkPanel collectionId={collectionId} /> },
            renderTrigger: ({ open, busy }: { open: () => void; busy: boolean }) => (
              <button
                type="button"
                aria-label={fill(it.share.collectionLabel, { name })}
                aria-haspopup="dialog"
                aria-busy={busy ? "true" : undefined}
                onClick={open}
                className={cn(ROW_PILL, PRESSABLE, size === "action" && "h-9 px-4 text-sm", "aria-busy:text-foreground-muted")}
              >
                {busy ? (
                  <>
                    <Loader2 aria-hidden="true" className={cn(size === "action" ? "size-4" : "size-3.5", "animate-spin motion-reduce:animate-none")} />
                    {it.download.working}
                  </>
                ) : (
                  <>
                    <Share2 aria-hidden="true" className={size === "action" ? "size-4" : "size-3.5"} />
                    {it.share.action}
                  </>
                )}
              </button>
            ),
          }
        : {})}
    />
  );
}
