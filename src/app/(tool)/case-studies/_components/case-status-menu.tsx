"use client";

import { Check, ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { PRIMARY_ACTION, SECONDARY_ACTION } from "@/app/_components/button-styles";
import { Dialog } from "@/app/_components/dialog";
import { StatusBadge } from "@/app/_components/status-badge";
import { moveCaseToDraft } from "@/app/(tool)/case-studies/actions";
import type { CaseStatus } from "@/modules/access";
import { fill, it } from "@/shared/i18n/it";
import { cn } from "@/shared/utils";

export interface CaseStatusMenuProps {
  caseId: string;
  /** The case name, for the trigger's accessible name and the dialog's title. */
  name: string;
  /** After the move: `refresh` reloads the page (the case list), `list` goes to it (the configurator, which has no drafts). */
  after?: "refresh" | "list";
  className?: string;
}

/** The menu's entries: the current status (ticked) and the one it can go to. */
const ENTRIES: readonly CaseStatus[] = ["approved", "draft"];

/**
 * The Approvato badge as a small status menu (owner, 2026-12-10), in the case list and the
 * configurator: a click opens Approvato (ticked) and Bozza; Bozza asks for confirmation, then
 * only the status changes (`moveCaseToDraft`), never the pages. The menu is placed `fixed` under
 * the badge, so the table's scroll box doesn't clip it. ↑/↓ move, Esc, Tab and a click elsewhere
 * close it. Rendered only for a role that may `approve`. A case that left Approvato meanwhile
 * says so and reloads; any other failure, a thrown call included, shows a retry message.
 */
export function CaseStatusMenu({ caseId, name, after = "refresh", className }: CaseStatusMenuProps) {
  const copy = it.caseStudies.statusMenu;
  const router = useRouter();
  const menuId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const label = fill(copy.label, { name });
  const open = at !== null;

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])')?.focus();
    const away = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node) && !button.current?.contains(event.target as Node)) setAt(null);
    };
    // A fixed menu would drift from its badge: scrolling or resizing closes it.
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

  const toggle = () => {
    if (open) {
      setAt(null);
      return;
    }
    const rect = button.current?.getBoundingClientRect();
    if (rect !== undefined) setAt({ top: rect.bottom + 4, left: rect.left });
  };

  const closeMenu = () => {
    setAt(null);
    button.current?.focus();
  };

  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Tab") {
      setAt(null);
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeMenu();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const entries = [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const index = entries.indexOf(document.activeElement as HTMLElement);
    entries[(index + (event.key === "ArrowDown" ? 1 : -1) + entries.length) % entries.length]?.focus();
  };

  const closeDialog = () => {
    if (pending) return;
    setConfirming(false);
    setFailure(null);
  };

  const confirm = async () => {
    if (pending) return;
    setPending(true);
    setFailure(null);
    try {
      const result = await moveCaseToDraft({ caseId });
      if (result.ok) {
        if (after === "list") {
          // Stays pending while the browser leaves the configurator.
          router.push("/case-studies");
          return;
        }
        setPending(false);
        setConfirming(false);
        router.refresh();
        return;
      }
      if (result.error.code === "INVALID_TRANSITION" || result.error.code === "STALE_STATUS" || result.error.code === "NOT_FOUND") {
        setFailure(copy.notApproved);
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
        ref={button}
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={toggle}
        className={cn("shrink-0 rounded-full transition-transform duration-150 ease-out active:scale-[0.97]", className)}
      >
        <StatusBadge
          status="approved"
          className="pr-2 transition-[filter] duration-150 hover:brightness-95"
          trailing={<ChevronDown aria-hidden="true" className={cn("-ml-0.5 size-3.5 transition-transform duration-150", open && "rotate-180")} />}
        />
      </button>
      {open && (
        <div
          ref={menu}
          id={menuId}
          role="menu"
          aria-label={label}
          onKeyDown={onKey}
          style={{ top: at.top, left: at.left }}
          className="fixed z-50 flex w-44 origin-top-left flex-col rounded-lg bg-surface-raised p-1 shadow-popover motion-safe:animate-dialog-in"
        >
          {ENTRIES.map((status) => {
            const current = status === "approved";
            return (
              <button
                key={status}
                type="button"
                role="menuitem"
                tabIndex={-1}
                aria-disabled={current || undefined}
                onClick={() => {
                  if (current) return;
                  setAt(null);
                  button.current?.focus();
                  setConfirming(true);
                }}
                className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left hover:bg-surface-hover focus-visible:bg-surface-hover aria-disabled:cursor-default aria-disabled:hover:bg-transparent"
              >
                <StatusBadge status={status} />
                {current && <Check aria-hidden="true" className="size-3.5 text-foreground-muted" />}
              </button>
            );
          })}
        </div>
      )}
      <Dialog
        open={confirming}
        onClose={closeDialog}
        title={fill(copy.title, { name })}
        description={copy.description}
        actions={
          <>
            <button type="button" onClick={closeDialog} className={SECONDARY_ACTION}>
              {copy.cancel}
            </button>
            <button type="button" data-autofocus aria-disabled={pending || undefined} onClick={confirm} className={PRIMARY_ACTION}>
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
