"use client";

import { Copy, Download, MoreHorizontal, PencilLine, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { PRESSABLE, PRIMARY_ACTION, SECONDARY_ACTION } from "@/app/_components/button-styles";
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

/** The menu's width, in px: it opens right-aligned under the "⋯" button. */
const MENU_WIDTH = 176;

export interface CaseRowMenuProps {
  caseId: string;
  name: string;
  status: CaseStatus;
  /** `fill details`: **Rinomina** (a Bozza, Da approvare or Approvato). */
  canRename: boolean;
  /** `create case`: **Duplica** (a Bozza or Approvato). */
  canDuplicate: boolean;
  /** After **Duplica**: the copy's code and name, for the table's confirmation line. */
  onDuplicated: (copy: { code: string; name: string }) => void;
}

type Entry = { key: "rename" | "duplicate" | "download"; label: string; icon: LucideIcon };

/**
 * A case row's "⋯" menu (owner 2026-12-14), last in the row where the Aggiornata column was:
 * **Rinomina** (a popup with the name), **Duplica** (its confirmation popup) and **Scarica**
 * (the format picker). Each shows only where it can work: Rinomina with `fill details` on a
 * Bozza, Da approvare or Approvato; Duplica with `create case` on a Bozza or Approvato; Scarica
 * on an Approvato. With none the button is not drawn. The menu is placed `fixed` under the
 * button, so the table's scroll box doesn't clip it; ↑/↓ move, Esc, Tab, scrolling and a click
 * elsewhere close it.
 */
export function CaseRowMenu({ caseId, name, status, canRename, canDuplicate, onDuplicated }: CaseRowMenuProps) {
  const copy = it.caseStudies.table.menu;
  const menuId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const [dialog, setDialog] = useState<Entry["key"] | null>(null);
  const open = at !== null;
  const label = fill(copy.label, { name });

  const entries: Entry[] = [];
  if (canRename && status !== "generating") entries.push({ key: "rename", label: copy.rename, icon: PencilLine });
  if (canDuplicate && (status === "draft" || status === "approved")) entries.push({ key: "duplicate", label: copy.duplicate, icon: Copy });
  if (status === "approved") entries.push({ key: "download", label: copy.download, icon: Download });

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const away = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node) && !button.current?.contains(event.target as Node)) setAt(null);
    };
    // A fixed menu would drift from its button: scrolling or resizing closes it.
    const drop = () => setAt(null);
    document.addEventListener("pointerdown", away);
    window.addEventListener("scroll", drop, true);
    window.addEventListener("resize", drop);
    return () => {
      document.removeEventListener("pointerdown", away);
      window.removeEventListener("scroll", drop, true);
      window.removeEventListener("resize", drop);
    };
  }, [open]);

  if (entries.length === 0) return null;

  const toggle = () => {
    if (open) {
      setAt(null);
      return;
    }
    const rect = button.current?.getBoundingClientRect();
    if (rect !== undefined) setAt({ top: rect.bottom + 4, left: Math.max(8, rect.right - MENU_WIDTH) });
  };

  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Tab") {
      setAt(null);
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setAt(null);
      button.current?.focus();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const items = [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const index = items.indexOf(document.activeElement as HTMLElement);
    items[(index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={toggle}
        className={cn(
          "inline-flex size-8 shrink-0 items-center justify-center rounded-full text-foreground-muted hover:bg-surface-hover hover:text-foreground-strong aria-expanded:bg-surface-hover aria-expanded:text-foreground-strong",
          PRESSABLE,
        )}
      >
        <MoreHorizontal aria-hidden="true" className="size-4" />
      </button>
      {open && (
        <div
          ref={menu}
          id={menuId}
          role="menu"
          aria-label={label}
          onKeyDown={onKey}
          style={{ top: at.top, left: at.left, width: MENU_WIDTH }}
          className="fixed z-50 flex origin-top-right flex-col rounded-lg bg-surface-raised p-1 shadow-popover motion-safe:animate-dialog-in"
        >
          {entries.map(({ key, label: entryLabel, icon: Icon }) => (
            <button
              key={key}
              type="button"
              role="menuitem"
              tabIndex={-1}
              onClick={() => {
                setAt(null);
                button.current?.focus();
                setDialog(key);
              }}
              className="flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left font-label text-[13px] text-foreground hover:bg-surface-hover focus-visible:bg-surface-hover"
            >
              <Icon aria-hidden="true" className="size-3.5 text-foreground-muted" />
              {entryLabel}
            </button>
          ))}
        </div>
      )}
      {/* Mounted while open: each opening starts from the current name. */}
      {dialog === "rename" && <RenameCaseDialog caseId={caseId} name={name} onClose={() => setDialog(null)} />}
      {canDuplicate && (status === "draft" || status === "approved") && (
        <DuplicateCaseDialog
          open={dialog === "duplicate"}
          onClose={() => setDialog(null)}
          caseId={caseId}
          name={name}
          status={status}
          onDuplicated={onDuplicated}
        />
      )}
      {status === "approved" && (
        <DownloadButton
          open={dialog === "download"}
          onOpenChange={(next) => setDialog(next ? "download" : null)}
          label={fill(it.download.caseLabel, { name })}
          title={fill(it.download.caseTitle, { name })}
          description={it.download.caseDescription}
          failedMessage={fill(it.download.failedCase, { name })}
          {...caseDownload(caseId)}
        />
      )}
    </>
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
