"use client";

import { ArrowLeft, Eye, Pencil, Redo2, Smartphone, Undo2 } from "lucide-react";
import Link from "next/link";
import { useId, useRef, useState, type ReactNode, type Ref } from "react";
import { PRIMARY_ACTION, PRIMARY_ACTION_INACTIVE, SECONDARY_ACTION } from "@/app/_components/button-styles";
import { StatusBadge } from "@/app/_components/status-badge";
import type { CaseStatus } from "@/modules/access";
import { FORMATS, type FormatId } from "@/modules/rendering";
import { it } from "@/shared/i18n/it";
import { cn } from "@/shared/utils";
import { ICON_BUTTON, SEG, SEG_BUTTON, SOON_ID } from "./styles";

/**
 * What the top bar shows of the document being edited. Neutral, so a client's intro
 * (4.11) or file (4.12) can fill it too: the frame below makes no case-only assumption.
 */
export interface ConfiguratorHeader {
  name: string;
  code: string;
  /** No badge without one (Story 4.12a: a client's file whose intro isn't ready yet). */
  status?: CaseStatus;
}

export interface TopBarProps {
  header: ConfiguratorHeader;
  /**
   * Owner 2026-12-04: the name is renamed in place (a case, with `fill details`); absent, it is
   * plain text (the client modes, a role without the permission). Called with the trimmed,
   * valid, changed name only.
   */
  onRename?: (name: string) => void;
  /** Owner 2026-12-10: shown in place of the status badge (an Approvato case's menu back to Bozza). */
  statusAction?: ReactNode;
  back: { href: string; label: string };
  formatId: FormatId;
  onFormat: (formatId: FormatId) => void;
  /** A tool of a later story was pressed: its name, for the canvas message. */
  onSoon: (tool: string) => void;
  /** In Anteprima (C37). */
  preview: boolean;
  onPreview: (on: boolean) => void;
  /** The eye/pencil button, for focus to land on when Esc leaves Anteprima. */
  previewRef?: Ref<HTMLButtonElement>;
  /** The autosave's state (Story 4.3a). */
  save: SaveState;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  /**
   * **Approva** (Story 4.8): `blocker` names what's left (an overflowing page, a missing
   * file) and makes it inactive (still focusable, so the reason can be read); undefined
   * while it can't apply (trial pages, an approved case).
   */
  approval?: { blocker: string | null; pending: boolean; onApprove: () => void };
  /**
   * Story 4.9: an Approvato case. **Approva** never shows; while a copy is pending, `update`
   * shows **Scarta le modifiche** and **Salva le modifiche** (inactive with
   * `blocker`, as Approva); without one, `exportAction` does.
   */
  approvedCase?: boolean;
  /** Story 4.12a: no Approva at all (a client's file whose intro isn't ready: there is nothing to approve). */
  hideApproval?: boolean;
  update?: { blocker: string | null; pending: boolean; onUpdate: () => void; onDiscard: () => void };
  /** Owner 2026-11-30: **Esporta** on an approved case; hidden (kept mounted) while `update` shows Scarta and Salva. */
  exportAction?: ReactNode;
  /** Owner 2026-12-11: **Crea mockup** (Beta) beside Anteprima, out of Anteprima; absent, not shown. */
  onMockup?: () => void;
}

/** *Salvato*, *Salvataggio…*, or *Non salvato. Nuovo tentativo…* after a failed save. */
export type SaveState = "saved" | "saving" | "retrying";

const SAVE_LABEL: Readonly<Record<SaveState, string>> = {
  saved: it.configurator.saved,
  saving: it.configurator.saving,
  retrying: it.configurator.retrying,
};

/** The longest name the rename takes, in characters once trimmed (as `CASE_NAME_MAX` on the server). */
export const NAME_MAX = 120;

/** What's wrong with a typed name, or null when it can be saved. */
function nameProblem(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed === "") return it.configurator.rename.empty;
  if ([...trimmed].length > NAME_MAX) return it.configurator.rename.tooLong;
  return null;
}

const NAME_TEXT = "font-label text-sm font-semibold text-foreground-strong";

/**
 * The document's name, renamed in place (owner 2026-12-04): a click turns it into a text
 * field; Enter or leaving the field saves, Esc cancels. A blank or too long name keeps the
 * field open with the reason; an unchanged one just closes.
 */
function EditableName({ name, onRename }: { name: string; onRename: (name: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  /** The name when the field opened: "unchanged" is measured against it, not a name that changed meanwhile. */
  const original = useRef(name);
  /** Set once the field closed, so the blur that may follow Enter or Esc saves nothing. */
  const closed = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  const problemId = useId();
  const hintId = useId();

  /** `refocus` after Enter and Esc only: leaving by Tab or a click keeps focus where it went. */
  const close = (refocus: boolean) => {
    closed.current = true;
    setDraft(null);
    setProblem(null);
    if (refocus) queueMicrotask(() => button.current?.focus());
  };
  const commit = (value: string, refocus: boolean) => {
    if (closed.current) return;
    const trimmed = value.trim();
    // Unchanged first: an older name over 120 characters can still be closed as it is.
    if (trimmed === original.current.trim()) {
      close(refocus);
      return;
    }
    const wrong = nameProblem(value);
    if (wrong !== null) {
      setProblem(wrong);
      return;
    }
    close(refocus);
    onRename(trimmed);
  };

  if (draft === null) {
    return (
      <>
        <span id={hintId} hidden>
          {it.configurator.rename.hint}
        </span>
        <button
          ref={button}
          type="button"
          title={it.configurator.rename.hint}
          aria-describedby={hintId}
          onClick={() => {
            closed.current = false;
            original.current = name;
            setDraft(name);
          }}
          className={cn(
            NAME_TEXT,
            "ml-1 min-w-0 cursor-text truncate rounded-md px-1.5 py-1 text-left transition-colors duration-150 hover:bg-surface-hover",
          )}
        >
          {name}
        </button>
      </>
    );
  }
  return (
    <div className="relative ml-1 min-w-0 flex-1">
      <input
        autoFocus
        type="text"
        value={draft}
        maxLength={NAME_MAX * 2}
        aria-label={it.configurator.rename.label}
        aria-invalid={problem !== null || undefined}
        aria-describedby={problem !== null ? problemId : undefined}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => {
          setDraft(event.target.value);
          setProblem(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            // Enter that ends an IME composition is the composition's, not a save.
            if (event.nativeEvent.isComposing) return;
            event.preventDefault();
            commit(event.currentTarget.value, true);
          } else if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            close(true);
          }
        }}
        onBlur={(event) => commit(event.currentTarget.value, false)}
        className={cn(
          NAME_TEXT,
          "h-8 w-full max-w-[28rem] rounded-md border border-border-strong bg-surface-raised px-1.5 outline-none focus:border-foreground-muted aria-invalid:border-danger",
        )}
      />
      {problem !== null && (
        <p
          id={problemId}
          role="alert"
          className="absolute top-full left-0 z-30 mt-1 rounded-md bg-surface-raised px-2 py-1 font-body text-[12.5px] whitespace-nowrap text-danger shadow-popover"
        >
          {problem}
        </p>
      )}
    </div>
  );
}

/** The top bar's left side: back, name (renamed in place with `onRename`), code and status badge. */
export function DocumentHeading({ header, back, onRename, statusAction }: Pick<TopBarProps, "header" | "back" | "onRename" | "statusAction">) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <Link
        href={back.href}
        aria-label={back.label}
        className="grid size-8 shrink-0 place-items-center rounded-full text-foreground transition-[background-color,transform] duration-150 hover:bg-surface-hover active:scale-[0.94]"
      >
        <ArrowLeft aria-hidden="true" className="size-[18px]" />
      </Link>
      {onRename === undefined ? (
        <span className={cn(NAME_TEXT, "ml-1 min-w-0 truncate")}>{header.name}</span>
      ) : (
        <EditableName name={header.name} onRename={onRename} />
      )}
      {statusAction ?? (header.status !== undefined && <StatusBadge status={header.status} className="shrink-0" />)}
    </div>
  );
}

/** The format switch, one segment per registry format with its ratio. Shared with an approved case's page (Story 5.2). */
export function FormatSwitch({ formatId, onFormat }: Pick<TopBarProps, "formatId" | "onFormat">) {
  return (
    <div role="group" aria-label={it.configurator.formats.label} className={SEG}>
      {FORMATS.map((format) => (
        <button key={format.id} type="button" aria-pressed={format.id === formatId} onClick={() => onFormat(format.id)} className={SEG_BUTTON}>
          {it.configurator.formats[format.id]}
          <small className="font-mono text-[11.5px] font-normal text-foreground-muted">{format.ratio}</small>
        </button>
      ))}
    </div>
  );
}

/**
 * The configurator's top bar (mockup `.top`): back, name, code and status badge on the
 * left; the format switch and the Anteprima eye in the centre (a pencil, *Torna
 * all’editor*, while in Anteprima); the save state, undo, redo and **Approva** on the
 * right. The save state follows the autosave (Story 4.3a); undo and redo are disabled
 * with nothing to undo or redo. **Approva** (Story 4.8) is active once nothing overflows
 * and no file is missing; without an approval to make it shows, inactive, and says it
 * arrives soon when pressed. On an Approvato case (Story 4.9) it never shows: a pending copy
 * gets **Scarta le modifiche** and **Salva le modifiche** instead; without one, **Esporta**.
 */
export function TopBar({
  header,
  onRename,
  statusAction,
  back,
  formatId,
  onFormat,
  onSoon,
  preview,
  onPreview,
  previewRef,
  save,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  approval,
  approvedCase = false,
  hideApproval = false,
  update,
  exportAction,
  onMockup,
}: TopBarProps) {
  const approvalReasonId = useId();
  const updateReasonId = useId();
  const previewLabel = preview ? it.configurator.preview.leave : it.configurator.preview.enter;
  return (
    <header
      className={cn(
        "grid h-14 shrink-0 items-center gap-4 border-b border-border bg-surface-sidebar px-3",
        // Scarta and Aggiorna (Story 4.9) are wider than Approva: on an approved case the right side is
        // reserved for them from the start (no jump on the first fork) and the name truncates.
        approvedCase ? "grid-cols-[minmax(0,1fr)_auto_34rem]" : "grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]",
      )}
    >
      <DocumentHeading header={header} back={back} onRename={onRename} statusAction={statusAction} />

      <div className="flex items-center gap-2">
        <FormatSwitch formatId={formatId} onFormat={onFormat} />
        {/* Anteprima: an eye; in Anteprima the same button is a pencil back to the editor (mockup `#previewBtn`). */}
        <button
          ref={previewRef}
          type="button"
          aria-pressed={preview}
          aria-label={previewLabel}
          title={previewLabel}
          onClick={() => onPreview(!preview)}
          className={cn(
            ICON_BUTTON,
            "size-8 bg-surface-raised text-foreground shadow-control aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:hover:bg-primary-hover",
          )}
        >
          {preview ? <Pencil aria-hidden="true" className="size-4" /> : <Eye aria-hidden="true" className="size-4" />}
        </button>
        {onMockup !== undefined && !preview && (
          <button type="button" data-mockup-open onClick={onMockup} className={cn(SECONDARY_ACTION, "h-8 shrink-0 gap-1.5 px-3 text-[13px]")}>
            <Smartphone aria-hidden="true" className="size-3.5" />
            {it.configurator.mockup.open}
            <span className="rounded-full bg-surface-control px-1.5 py-px font-label text-[10px] font-semibold tracking-[0.04em] text-foreground-muted uppercase">
              {it.configurator.mockup.beta}
            </span>
          </button>
        )}
      </div>

      <div className="flex min-w-0 items-center justify-end gap-2">
        <span
          aria-live="polite"
          data-save-state={save}
          className={cn("mr-1 truncate font-label text-[12.5px] text-foreground-muted", save === "retrying" && "text-danger")}
        >
          {SAVE_LABEL[save]}
        </span>
        <button
          type="button"
          disabled={!canUndo}
          aria-label={it.configurator.undo}
          aria-keyshortcuts="Meta+Z Control+Z"
          title={it.configurator.undoHint}
          onClick={onUndo}
          className={cn(ICON_BUTTON, "disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-foreground-muted")}
        >
          <Undo2 aria-hidden="true" className="size-4" />
        </button>
        <button
          type="button"
          disabled={!canRedo}
          aria-label={it.configurator.redo}
          aria-keyshortcuts="Meta+Shift+Z Control+Shift+Z"
          title={it.configurator.redoHint}
          onClick={onRedo}
          className={cn(ICON_BUTTON, "disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-foreground-muted")}
        >
          <Redo2 aria-hidden="true" className="size-4" />
        </button>
        {approvedCase && exportAction !== undefined && (
          // Hidden, not unmounted, while a copy is pending: an export already asked for keeps its wait.
          <div hidden={update !== undefined} className="contents">
            <span aria-hidden="true" className="mx-1 h-5 w-px bg-border-strong" />
            {exportAction}
          </div>
        )}
        {approvedCase ? (
          update === undefined ? null : (
            <>
              <span aria-hidden="true" className="mx-1 h-5 w-px bg-border-strong" />
              <button
                type="button"
                disabled={update.pending}
                onClick={update.onDiscard}
                className={cn(SECONDARY_ACTION, "shrink-0 disabled:opacity-50")}
              >
                {it.configurator.approvedEdit.discard}
              </button>
              {/* What's left before updating, as for Approva (Story 4.8). */}
              {update.blocker !== null && (
                <span id={updateReasonId} className="sr-only">
                  {update.blocker}
                </span>
              )}
              <button
                type="button"
                aria-disabled={update.blocker !== null || update.pending ? "true" : undefined}
                aria-describedby={update.blocker !== null ? updateReasonId : undefined}
                title={update.blocker ?? undefined}
                onClick={() => {
                  if (update.blocker === null && !update.pending) update.onUpdate();
                }}
                className={cn(PRIMARY_ACTION, "shrink-0 aria-disabled:cursor-not-allowed aria-disabled:opacity-50")}
              >
                {it.configurator.approvedEdit.update}
              </button>
            </>
          )
        ) : (
          <span aria-hidden="true" className="mx-1 h-5 w-px bg-border-strong" />
        )}
        {approvedCase || hideApproval ? null : approval === undefined ? (
          <button
            type="button"
            aria-disabled="true"
            aria-describedby={SOON_ID}
            title={it.configurator.soon}
            onClick={() => onSoon(it.configurator.approve)}
            className={cn(PRIMARY_ACTION, PRIMARY_ACTION_INACTIVE, "cursor-default")}
          >
            {it.configurator.approve}
          </button>
        ) : (
          <>
            {/* What's left before approving (Story 4.8): named for assistive tech and as the button's hint. */}
            {approval.blocker !== null && (
              <span id={approvalReasonId} className="sr-only">
                {approval.blocker}
              </span>
            )}
            <button
              type="button"
              aria-disabled={approval.blocker !== null || approval.pending ? "true" : undefined}
              aria-describedby={approval.blocker !== null ? approvalReasonId : undefined}
              title={approval.blocker ?? undefined}
              onClick={() => {
                if (approval.blocker === null && !approval.pending) approval.onApprove();
              }}
              className={cn(PRIMARY_ACTION, "aria-disabled:cursor-not-allowed aria-disabled:opacity-50")}
            >
              {it.configurator.approve}
            </button>
          </>
        )}
      </div>
    </header>
  );
}
