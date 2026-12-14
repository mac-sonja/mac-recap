"use client";

import { MoreHorizontal, type LucideIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { PRESSABLE } from "@/app/_components/button-styles";
import { cn } from "@/shared/utils";

/** The menu's width, in px: it opens right-aligned under the "⋯" button. */
const MENU_WIDTH = 176;

export interface RowMenuItem {
  key: string;
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
  /** Drawn in the danger colour (Elimina). */
  danger?: boolean;
}

export interface RowMenuProps {
  /** The button's and the menu's accessible name, e.g. "Altre azioni per Pitch moda". */
  label: string;
  /** In order; with none the button is not drawn. */
  items: readonly RowMenuItem[];
}

/**
 * A table row's "⋯" menu (owner 2026-12-14), the same in Case history and Raccolte: a button
 * that opens a short list of actions (`role="menu"`), focus on its first item. The menu is placed
 * `fixed` under the button, right-aligned, so the table's scroll box doesn't clip it. ↑/↓ move,
 * Esc returns focus to the button; Tab, scrolling, resizing and a click elsewhere close it.
 * Choosing an item closes the menu and runs it (each opens its own popup).
 */
export function RowMenu({ label, items }: RowMenuProps) {
  const menuId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const open = at !== null;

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

  if (items.length === 0) return null;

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
    const entries = [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const index = entries.indexOf(document.activeElement as HTMLElement);
    entries[(index + (event.key === "ArrowDown" ? 1 : -1) + entries.length) % entries.length]?.focus();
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
          {items.map(({ key, label: itemLabel, icon: Icon, onSelect, danger }) => (
            <button
              key={key}
              type="button"
              role="menuitem"
              tabIndex={-1}
              onClick={() => {
                setAt(null);
                button.current?.focus();
                onSelect();
              }}
              className={cn(
                "flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left font-label text-[13px] text-foreground hover:bg-surface-hover focus-visible:bg-surface-hover",
                danger && "text-danger",
              )}
            >
              <Icon aria-hidden="true" className={cn("size-3.5", danger ? "text-danger" : "text-foreground-muted")} />
              {itemLabel}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
