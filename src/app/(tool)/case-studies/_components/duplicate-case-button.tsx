"use client";

import { Copy } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PRIMARY_ACTION, SECONDARY_ACTION } from "@/app/_components/button-styles";
import { Dialog } from "@/app/_components/dialog";
import { duplicateCaseStudy } from "@/app/(tool)/case-studies/actions";
import { fill, it } from "@/shared/i18n/it";
import { cn } from "@/shared/utils";

export interface DuplicateCaseButtonProps {
  caseId: string;
  name: string;
  /** The row's status: an Approvato makes an approved copy, a Bozza a draft one (owner 2026-12-10). */
  status?: "approved" | "draft";
  /** After the copy is made: its code and name, for the table's confirmation line. */
  onDuplicated: (copy: { code: string; name: string }) => void;
}

/**
 * **Duplica** on an Approvato row of the case history table (owner 2026-11-30): a copy icon
 * left of Scarica that opens a confirmation popup. **Duplica** there makes "Copia di {name}",
 * already approved, with its own code, the same pages and copies of the files; the list
 * reloads and the person stays on it. Rendered only for a role that may `create case`. A
 * failure stays in the popup with a retry line; a case no longer approved says so and reloads.
 * On a Bozza row (owner 2026-12-10) the copy is a Bozza too, with the same pages if it has any.
 */
export function DuplicateCaseButton({ caseId, name, status = "approved", onDuplicated }: DuplicateCaseButtonProps) {
  const copy = it.caseStudies.duplicate;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const label = fill(copy.button, { name });

  const close = () => {
    if (pending) return;
    setOpen(false);
    setFailure(null);
  };

  const confirm = async () => {
    if (pending) return;
    setPending(true);
    setFailure(null);
    try {
      const result = await duplicateCaseStudy({ caseId });
      if (result.ok) {
        setOpen(false);
        onDuplicated({ code: result.value.code, name: result.value.name });
        router.refresh();
      } else if (result.error.code === "CASE_NOT_DUPLICABLE" || result.error.code === "NOT_FOUND") {
        setFailure(status === "draft" ? copy.notDraft : copy.notApproved);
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
    <>
      <button
        type="button"
        aria-label={label}
        title={label}
        onClick={() => setOpen(true)}
        className="inline-flex size-7 items-center justify-center rounded-full text-foreground-muted transition-[background-color,color,transform] duration-150 ease-out hover:bg-surface-hover hover:text-foreground-strong active:scale-[0.97]"
      >
        <Copy aria-hidden="true" className="size-3.5" />
      </button>
      <Dialog
        open={open}
        onClose={close}
        title={fill(copy.title, { name })}
        description={fill(status === "draft" ? copy.draftDescription : copy.description, { name })}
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
    </>
  );
}
