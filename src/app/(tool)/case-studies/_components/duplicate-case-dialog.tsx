"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { PRIMARY_ACTION, SECONDARY_ACTION } from "@/app/_components/button-styles";
import { Dialog } from "@/app/_components/dialog";
import { duplicateCaseStudy } from "@/app/(tool)/case-studies/actions";
import { fill, it } from "@/shared/i18n/it";
import { cn } from "@/shared/utils";

export interface DuplicateCaseDialogProps {
  open: boolean;
  onClose: () => void;
  caseId: string;
  name: string;
  /**
   * The row's status: an Approvato makes an approved copy, a Bozza a draft one (owner
   * 2026-12-10), a Da approvare a draft one too (owner 2026-12-14).
   */
  status?: "approved" | "draft" | "in_review";
  /** After the copy is made: its code and name, for the table's confirmation line. */
  onDuplicated: (copy: { code: string; name: string }) => void;
}

/**
 * **Duplica**, a row's icon in the case history table (owner 2026-11-30): a confirmation popup. **Duplica** there makes "Copia di {name}", already
 * approved, with its own code, the same pages and copies of the files; the list reloads and the
 * person stays on it. Opened only for a role that may `create case`. A failure stays in the
 * popup with a retry line; a case no longer approved says so and reloads. On a Bozza row (owner
 * 2026-12-10) the copy is a Bozza too, with the same pages if it has any; on a Da approvare row
 * (owner 2026-12-14) a Bozza with its pages.
 */
export function DuplicateCaseDialog({ open, onClose, caseId, name, status = "approved", onDuplicated }: DuplicateCaseDialogProps) {
  const copy = it.caseStudies.duplicate;
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const close = () => {
    if (pending) return;
    setFailure(null);
    onClose();
  };

  const confirm = async () => {
    if (pending) return;
    setPending(true);
    setFailure(null);
    try {
      const result = await duplicateCaseStudy({ caseId });
      if (result.ok) {
        setPending(false);
        onClose();
        onDuplicated({ code: result.value.code, name: result.value.name });
        router.refresh();
        return;
      }
      if (result.error.code === "CASE_NOT_DUPLICABLE" || result.error.code === "NOT_FOUND") {
        setFailure(status === "draft" ? copy.notDraft : status === "in_review" ? copy.notInReview : copy.notApproved);
        router.refresh();
      } else {
        setFailure(copy.failed);
      }
    } catch {
      setFailure(copy.failed);
    }
    setPending(false);
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      title={fill(copy.title, { name })}
      description={fill(status === "approved" ? copy.description : copy.draftDescription, { name })}
      actions={
        <>
          <button type="button" data-autofocus onClick={close} className={SECONDARY_ACTION}>
            {copy.cancel}
          </button>
          <button
            type="button"
            aria-disabled={pending || undefined}
            onClick={() => void confirm()}
            className={cn(PRIMARY_ACTION, "aria-disabled:opacity-60")}
          >
            {pending ? copy.working : copy.confirm}
          </button>
        </>
      }
    >
      <p role="alert" className="font-body text-sm text-danger empty:hidden">
        {failure ?? ""}
      </p>
    </Dialog>
  );
}
