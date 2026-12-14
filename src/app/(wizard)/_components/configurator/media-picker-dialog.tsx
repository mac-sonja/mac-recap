"use client";

import { useState } from "react";
import { SECONDARY_ACTION } from "@/app/_components/button-styles";
import { Dialog } from "@/app/_components/dialog";
import type { ListedAsset } from "@/modules/material";
import type { RenderAsset } from "@/modules/rendering";
import { it } from "@/shared/i18n/it";
import { cn } from "@/shared/utils";
import type { MediaUploadRules } from "./media-files";
import { MediaTab } from "./media-tab";
import { SEG, SEG_BUTTON } from "./styles";
import type { Subject } from "./use-document";

const copy = it.configurator.media.picker;

export interface MediaPickerDialogProps {
  /** The kind of the element double-clicked; null: closed. */
  kind: "image" | "video" | null;
  subject: Subject;
  /** The case's images and videos as last listed; client mode: the client's. */
  files: readonly ListedAsset[];
  /** The client's (client mode: its cases'), shown under "Del cliente". */
  clientFiles: readonly ListedAsset[];
  rules: MediaUploadRules;
  assets: Readonly<Record<string, RenderAsset>>;
  onPage: ReadonlySet<string>;
  say: (text: string) => void;
  /** The file chosen, or the first one uploaded: it replaces the element's. */
  onPick: (file: ListedAsset) => void;
  /** The Media read again after an upload: the configurator and the right panel's tab keep up. */
  onListed: (files: readonly ListedAsset[]) => void;
  /** An upload added files: the right panel's Media tab reads its files again. */
  onUploaded: () => void;
  onClose: () => void;
}

/**
 * **Cambia immagine** / **Cambia video** (owner 2026-12-14): a double-click on an image or
 * video opens it. **Carica** uploads to the case's Media (client mode: the client's) and the
 * first file uploaded takes the element's place; **Dai Media** lists the case's files and the
 * client's, of that kind only, and a click takes its place. Annulla or Esc changes nothing.
 */
export function MediaPickerDialog(props: MediaPickerDialogProps) {
  // Mounted only while open, so each opening starts on its first tab.
  return props.kind === null ? null : <OpenMediaPicker {...props} kind={props.kind} />;
}

function OpenMediaPicker({
  kind,
  subject,
  files,
  clientFiles,
  rules,
  assets,
  onPage,
  say,
  onPick,
  onListed,
  onUploaded,
  onClose,
}: MediaPickerDialogProps & { kind: "image" | "video" }) {
  // Something to pick already: the Media first; nothing yet: the upload.
  const [tab, setTab] = useState<"upload" | "media">(() => ([...files, ...clientFiles].some((f) => f.kind === kind) ? "media" : "upload"));
  const pick = (file: ListedAsset) => {
    onPick(file);
    onClose();
  };
  const shared = { subject, initialFiles: files, clientFiles, rules, assets, onPage, query: "", view: "grid" as const, say, onListed, kind };

  return (
    <Dialog
      open
      wide
      onClose={onClose}
      title={copy.title[kind]}
      description={copy.lead}
      actions={
        <button type="button" onClick={onClose} className={cn(SECONDARY_ACTION, "h-9 px-4")}>
          {copy.cancel}
        </button>
      }
    >
      <div role="group" aria-label={copy.tabs.label} className={cn(SEG, "flex")}>
        {/* Focus starts on the tab shown, so the ring never sits on the other one. */}
        <button type="button" data-autofocus={tab === "upload" ? "" : undefined} aria-pressed={tab === "upload"} onClick={() => setTab("upload")} className={cn(SEG_BUTTON, "flex-1 px-1.5")}>
          {copy.tabs.upload}
        </button>
        <button type="button" data-autofocus={tab === "media" ? "" : undefined} aria-pressed={tab === "media"} onClick={() => setTab("media")} className={cn(SEG_BUTTON, "flex-1 px-1.5")}>
          {copy.tabs.media}
        </button>
      </div>
      <div className="mt-3 flex h-[360px] min-h-0 flex-col overflow-hidden rounded-xl bg-surface-sidebar">
        {/* One mounted at a time: each reads the files afresh from the configurator's list. */}
        {tab === "upload" ? (
          <MediaTab
            hidden={false}
            part="upload"
            {...shared}
            onUploaded={(added) => {
              onUploaded();
              const first = added.find((f) => f.kind === kind);
              if (first !== undefined) pick(first);
            }}
          />
        ) : (
          <MediaTab hidden={false} part="list" columns={3} {...shared} onPick={pick} />
        )}
      </div>
    </Dialog>
  );
}
