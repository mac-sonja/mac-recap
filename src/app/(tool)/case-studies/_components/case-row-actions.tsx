"use client";

import { Copy, Pencil, PencilLine } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { PRESSABLE, PRIMARY_ACTION, ROW_PILL, SECONDARY_ACTION } from "@/app/_components/button-styles";
import { Dialog } from "@/app/_components/dialog";
import { DownloadButton } from "@/app/_components/download-button";
import { FIELD, FIELD_LABEL } from "@/app/_components/field-styles";
import { renameCase } from "@/app/(wizard)/case-studies/[caseId]/configurator/actions";
import type { CaseStatus } from "@/shared/case-status";
import { fill, it } from "@/shared/i18n/it";
import { cn } from "@/shared/utils";
import { caseDownload } from "./case-download";
import { DuplicateCaseDialog } from "./duplicate-case-dialog";

/** The longest name the rename takes, in characters once trimmed (as `CASE_NAME_MAX` on the server). */
const NAME_MAX = 120;

/** A row's icon button, as Raccolte's (owner 2026-12-14). */
const ICON = "inline-flex size-8 items-center justify-center rounded-md text-foreground-muted transition-[background-color,color,transform] duration-150 ease-out hover:bg-surface-hover hover:text-foreground active:scale-[0.97]";

export interface CaseRowActionsProps {
  caseId: string;
  name: string;
  status: CaseStatus;
  /** Where **Modifica** goes; `null` hides it (no `edit`, or In elaborazione). */
  editHref: string | null;
  /** `fill details`: **Rinomina** (a Bozza, Da approvare or Approvato). */
  canRename: boolean;
  /** `create case`: **Duplica** (a Bozza, Da approvare or Approvato). */
  canDuplicate: boolean;
  /** After **Duplica**: the copy's code and name, for the table's confirmation line. */
  onDuplicated: (copy: { code: string; name: string }) => void;
}

/**
 * A case row's buttons (owner 2026-12-14, laid out as Raccolte's): **Scarica** (an Approvato)
 * next to **Modifica**, then the **Duplica** and **Rinomina** icons, each opening its popup.
 * Each shows only where it can work: Duplica with `create case` on anything but In elaborazione;
 * Rinomina with `fill details` on anything but In elaborazione. A missing icon keeps its place,
 * so the icons line up from row to row.
 */
export function CaseRowActions({ caseId, name, status, editHref, canRename, canDuplicate, onDuplicated }: CaseRowActionsProps) {
  const [dialog, setDialog] = useState<"rename" | "duplicate" | null>(null);
  const duplicable = canDuplicate && status !== "generating";
  const renamable = canRename && status !== "generating";
  const duplicateLabel = fill(it.caseStudies.duplicate.button, { name });
  const renameLabel = fill(it.caseStudies.rename.label, { name });

  return (
    <div className="flex items-center justify-end gap-1.5">
      {status === "approved" && (
        <DownloadButton
          label={fill(it.download.caseLabel, { name })}
          title={fill(it.download.caseTitle, { name })}
          description={it.download.caseDescription}
          failedMessage={fill(it.download.failedCase, { name })}
          {...caseDownload(caseId)}
        />
      )}
      {editHref !== null && (
        <Link href={editHref} aria-label={fill(it.caseStudies.table.editLabel, { name })} className={cn(ROW_PILL, PRESSABLE)}>
          <Pencil aria-hidden="true" className="size-3.5" />
          {it.caseStudies.table.edit}
        </Link>
      )}
      {duplicable ? (
        <button type="button" aria-label={duplicateLabel} title={it.caseStudies.duplicate.confirm} onClick={() => setDialog("duplicate")} className={ICON}>
          <Copy aria-hidden="true" className="size-4" />
        </button>
      ) : (
        <span aria-hidden="true" className="size-8" />
      )}
      {renamable ? (
        <button type="button" aria-label={renameLabel} title={it.caseStudies.rename.button} onClick={() => setDialog("rename")} className={ICON}>
          <PencilLine aria-hidden="true" className="size-4" />
        </button>
      ) : (
        <span aria-hidden="true" className="size-8" />
      )}
      {/* Mounted while open: each opening starts from the current name. */}
      {dialog === "rename" && <RenameCaseDialog caseId={caseId} name={name} onClose={() => setDialog(null)} />}
      {duplicable && (
        <DuplicateCaseDialog
          open={dialog === "duplicate"}
          onClose={() => setDialog(null)}
          caseId={caseId}
          name={name}
          status={status === "approved" ? "approved" : status === "in_review" ? "in_review" : "draft"}
          onDuplicated={onDuplicated}
        />
      )}
    </div>
  );
}

/** What's wrong with a typed name, or null when it can be saved. */
function nameProblem(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed === "") return it.caseStudies.rename.empty;
  if ([...trimmed].length > NAME_MAX) return it.caseStudies.rename.tooLong;
  return null;
}

/**
 * **Rinomina** (owner 2026-12-14): the case's name in a popup, 1–120 characters, saved with
 * `renameCase` (only the name changes: never the code, a page or the approved version). The
 * list reloads after. A case gone In elaborazione meanwhile says so; any other failure, a
 * thrown call included, shows a retry line.
 */
export function RenameCaseDialog({ caseId, name, onClose }: { caseId: string; name: string; onClose: () => void }) {
  const copy = it.caseStudies.rename;
  const router = useRouter();
  const inputId = useId();
  const errorId = useId();
  const [value, setValue] = useState(name);
  const [problem, setProblem] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const close = () => {
    if (!pending) onClose();
  };

  const save = async () => {
    if (pending) return;
    const wrong = nameProblem(value);
    setProblem(wrong);
    setFailure(null);
    if (wrong !== null) return;
    if (value.trim() === name) {
      onClose();
      return;
    }
    setPending(true);
    try {
      const result = await renameCase({ caseId, name: value.trim() });
      setPending(false);
      if (result.ok) {
        onClose();
        router.refresh();
        return;
      }
      if (result.error.code === "INVALID_INPUT") setProblem(copy.empty);
      else if (result.error.code === "STALE_STATUS") {
        setFailure(copy.stale);
        router.refresh();
      } else setFailure(copy.failed);
    } catch {
      setPending(false);
      setFailure(copy.failed);
    }
  };

  return (
    <Dialog
      open
      onClose={close}
      title={copy.title}
      actions={
        <>
          <button type="button" onClick={close} className={SECONDARY_ACTION}>
            {copy.cancel}
          </button>
          <button type="button" aria-disabled={pending || undefined} onClick={() => void save()} className={cn(PRIMARY_ACTION, "aria-disabled:opacity-60")}>
            {pending ? copy.working : copy.save}
          </button>
        </>
      }
    >
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <label htmlFor={inputId} className={FIELD_LABEL}>
          {copy.field}
        </label>
        <input
          id={inputId}
          type="text"
          data-autofocus
          autoComplete="off"
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setProblem(null);
          }}
          onFocus={(event) => event.currentTarget.select()}
          aria-invalid={problem !== null || undefined}
          aria-describedby={problem !== null ? errorId : undefined}
          readOnly={pending}
          className={FIELD}
        />
        {problem !== null && (
          <p id={errorId} className="font-body text-xs text-danger">
            {problem}
          </p>
        )}
        <p role="alert" className="font-body text-sm text-danger empty:hidden">
          {failure ?? ""}
        </p>
      </form>
    </Dialog>
  );
}
