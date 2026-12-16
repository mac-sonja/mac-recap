"use client";

import { Check, Link2, Loader2, Share2 } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { DANGER_ACTION, PRESSABLE, ROW_PILL, SECONDARY_ACTION } from "@/app/_components/button-styles";
import { Dialog } from "@/app/_components/dialog";
import { DownloadButton } from "@/app/_components/download-button";
import type { FormatId } from "@/modules/rendering";
import { fill, it } from "@/shared/i18n/it";
import { cn } from "@/shared/utils";
import { caseDownload } from "./case-download";
import { copyCollectionShareLink, getCollectionShareLink, turnOffCollectionShareLink } from "../../collections/share-actions";
import { copyShareLink, getShareLink, turnOffShareLink, type ShareLinkView } from "../share-actions";

/** Owner 2026-12-15: a link shows Presentazione only, for now. */
const SHARE_FORMAT = "presentazione_16_9" as const;

/** How long **Copiato** stays on the button, in ms. */
const COPIED_MS = 2000;

export interface CaseShareButtonProps {
  /** The case to export; null without the `export` permission (the picker shows, its Esporta stays inactive). */
  caseId: string | null;
  /** The case to share; null without the `create link` permission (no **Condividi link** tab). */
  shareCaseId: string | null;
  name: string;
  /** The format in view, ticked when the export picker opens. */
  currentFormat?: FormatId;
  /** `row` (default): the configurator's top bar; `action`: as tall as the primary button beside it (a case's page header). */
  size?: "row" | "action";
}

/**
 * **Condividi** on an Approvato case (owner 2026-12-15), in the configurator and on the case page:
 * one popup with two tabs, **Scarica** (the export picker, as before) and **Condividi link** (the
 * link panel), like a row's "⋯" → Condividi. No menu in between. Without `create link` only the
 * picker shows. While a file is made the button says so, as the export pill did.
 */
export function CaseShareButton({ caseId, shareCaseId, name, currentFormat, size = "row" }: CaseShareButtonProps) {
  const handlers = useMemo(() => (caseId === null ? {} : caseDownload(caseId)), [caseId]);
  return (
    <DownloadButton
      actionLabel={it.download.collectionAction}
      label={fill(it.share.label, { name })}
      title={shareCaseId === null ? fill(it.download.caseExportTitle, { name }) : fill(it.share.label, { name })}
      description={it.download.caseDescription}
      failedMessage={fill(it.download.failedCase, { name })}
      {...(currentFormat === undefined ? {} : { currentFormat })}
      {...handlers}
      {...(shareCaseId === null
        ? {}
        : { linkTab: { label: it.share.linkTab, description: it.share.description, content: <ShareLinkPanel caseId={shareCaseId} /> } })}
      renderTrigger={({ open, busy }) => (
        <button
          type="button"
          aria-label={fill(it.share.label, { name })}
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
      )}
    />
  );
}

/** "15 dicembre 2026". */
const dateOf = (iso: string) =>
  new Date(iso).toLocaleDateString("it-IT", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

/** The link's full address in this browser. */
const urlOf = (link: ShareLinkView) => `${window.location.origin}${link.path}`;

type Notice = { kind: "status" | "alert"; text: string } | null;

export interface ShareLinkDialogProps {
  open: boolean;
  onClose: () => void;
  caseId: string;
  name: string;
}

/**
 * **Copia link** (Stories 5.5, 5.7; owner 2026-12-15): one row, Presentazione, with its own
 * **Copia link** on the right. Who can open it is said above, plainly. Copying hands back the
 * case's live link or makes one, and puts its address on the clipboard (*Copiato* on the button
 * for a moment). With a live link the row says since when, shows the address, and offers
 * **Disattiva**, confirmed in place: the link then shows "non più disponibile", and the next
 * Copia link makes a new one.
 */
export function ShareLinkDialog({ open, onClose, caseId, name }: ShareLinkDialogProps) {
  return (
    <Dialog open={open} onClose={onClose} title={fill(it.share.title, { name })} description={it.share.description} closeLabel={it.share.close}>
      {/* Mounted while open: each opening reads the live link afresh and forgets what it said. */}
      {open && <ShareLinkPanel caseId={caseId} />}
    </Dialog>
  );
}

/** What a link panel shares: a case, or a raccolta (owner 2026-12-16). */
export type ShareLinkSubject = { caseId: string } | { collectionId: string };

/** The three server actions for the subject: a case's, or a raccolta's. */
function linkActionsOf(subject: ShareLinkSubject) {
  if ("collectionId" in subject) {
    const input = { collectionId: subject.collectionId, format: SHARE_FORMAT };
    return {
      key: `collection:${subject.collectionId}`,
      read: () => getCollectionShareLink(input),
      copy: () => copyCollectionShareLink(input),
      turnOff: () => turnOffCollectionShareLink(input),
    };
  }
  const input = { caseId: subject.caseId, format: SHARE_FORMAT };
  return {
    key: `case:${subject.caseId}`,
    read: () => getShareLink(input),
    copy: () => copyShareLink(input),
    turnOff: () => turnOffShareLink(input),
  };
}

/**
 * The inside of the link popup: Presentazione and its **Copia link** (and **Disattiva**). Also the
 * **Copia link** tab of a row's **Condividi** popup (owner 2026-12-15), and of a raccolta's
 * (owner 2026-12-16: pass `collectionId`). Reads the live link when it mounts: mount it only while shown.
 */
export function ShareLinkPanel(subject: ShareLinkSubject) {
  const actions = linkActionsOf(subject);
  const subjectKey = actions.key;
  const [link, setLink] = useState<ShareLinkView | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [asking, setAsking] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [manual, setManual] = useState(false);
  const urlId = useId();
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Showing reads the live link afresh (someone may have turned it off meanwhile).
  useEffect(() => {
    let cancelled = false;
    void linkActionsOf(subject)
      .read()
      .then(
        (result) => {
          if (!cancelled && result.ok) setLink(result.value);
        },
        () => {},
      );
    return () => {
      cancelled = true;
    };
    // The subject's key names it: a new object for the same case or raccolta reads nothing again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subjectKey]);

  useEffect(
    () => () => {
      if (copiedTimer.current !== null) clearTimeout(copiedTimer.current);
    },
    [],
  );

  async function copy() {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    setAsking(false);
    try {
      const request = actions.copy();
      // The copy starts in the click itself, with the address to come: Safari refuses a copy made
      // after waiting on the server (the click no longer counts). Without ClipboardItem it waits.
      const address = request.then((result) => (result.ok ? urlOf(result.value) : Promise.reject(new Error(result.error.code))));
      const copying =
        typeof ClipboardItem !== "undefined" && typeof navigator.clipboard?.write === "function"
          ? navigator.clipboard.write([new ClipboardItem({ "text/plain": address.then((url) => new Blob([url], { type: "text/plain" })) })])
          : address.then((url) => navigator.clipboard.writeText(url));
      // A refused link rejects the copy too: that is said below, not left unhandled.
      copying.catch(() => {});
      const result = await request;
      if (!result.ok) {
        setNotice({
          kind: "alert",
          text: result.error.code === "NOT_APPROVED" ? ("collectionId" in subject ? it.share.collectionNotApproved : it.share.notApproved) : it.share.failed,
        });
        return;
      }
      setLink(result.value);
      try {
        await copying.catch(() => navigator.clipboard.writeText(urlOf(result.value)));
        setManual(false);
        setCopied(true);
        setNotice({ kind: "status", text: it.share.copiedStatus });
        if (copiedTimer.current !== null) clearTimeout(copiedTimer.current);
        copiedTimer.current = setTimeout(() => setCopied(false), COPIED_MS);
      } catch {
        setManual(true);
        setNotice({ kind: "alert", text: it.share.copyBlocked });
      }
    } catch {
      setNotice({ kind: "alert", text: it.share.failed });
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const result = await actions.turnOff();
      if (!result.ok) {
        setNotice({ kind: "alert", text: it.share.turnOffFailed });
        return;
      }
      setLink(null);
      setAsking(false);
      setCopied(false);
      setManual(false);
      setNotice({ kind: "status", text: it.share.turnedOff });
    } catch {
      setNotice({ kind: "alert", text: it.share.turnOffFailed });
    } finally {
      setBusy(false);
    }
  }

  const format = it.download.format[SHARE_FORMAT];

  return (
    <>
      <ul aria-label={it.share.formats} className="flex flex-col gap-2">
        <li className="flex flex-col gap-3 rounded-lg border border-border bg-surface-raised px-4 py-3">
          <div className="flex items-center gap-3">
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-label text-sm font-semibold text-foreground-strong">{format.name}</span>
              <span className="font-label text-xs text-foreground-muted">{link === null ? format.hint : fill(it.share.live, { date: dateOf(link.createdAt) })}</span>
            </span>
            <button
              type="button"
              onClick={() => void copy()}
              aria-busy={busy ? "true" : undefined}
              aria-describedby={link === null ? undefined : urlId}
              className={cn(SECONDARY_ACTION, "h-8 shrink-0 px-3 text-[13px] aria-busy:text-foreground-muted")}
            >
              {copied ? <Check aria-hidden="true" className="size-3.5" /> : <Link2 aria-hidden="true" className="size-3.5" />}
              {copied ? it.share.copied : it.share.copyLink}
            </button>
          </div>
          {link !== null && (
            <div className="flex items-center gap-2 border-t border-border pt-3">
              <input
                id={urlId}
                readOnly
                value={urlOf(link)}
                aria-label={it.share.copyLink}
                onFocus={(event) => event.currentTarget.select()}
                className={cn("h-8 min-w-0 flex-1 truncate rounded-md bg-surface-control px-2 font-mono text-[12px] text-foreground-muted", manual && "text-foreground-strong")}
              />
              {!asking && (
                <button
                  type="button"
                  onClick={() => setAsking(true)}
                  className={cn("inline-flex h-8 shrink-0 items-center rounded-full px-3 font-label text-[13px] font-medium text-danger hover:bg-surface-hover", PRESSABLE)}
                >
                  {it.share.turnOff}
                </button>
              )}
            </div>
          )}
          {link !== null && asking && (
            <div role="group" aria-label={it.share.turnOffAsk} className="flex flex-wrap items-center gap-2 rounded-md bg-surface-control px-3 py-2">
              <p className="min-w-0 flex-1 font-label text-[13px] text-foreground">{it.share.turnOffAsk}</p>
              <button
                type="button"
                onClick={() => setAsking(false)}
                className={cn("inline-flex h-8 items-center rounded-full px-3 font-label text-[13px] font-medium text-foreground hover:bg-surface-hover", PRESSABLE)}
              >
                {it.share.cancel}
              </button>
              <button type="button" onClick={() => void turnOff()} aria-busy={busy ? "true" : undefined} className={cn(DANGER_ACTION, "h-8 px-3 text-[13px]")}>
                {it.share.turnOff}
              </button>
            </div>
          )}
        </li>
      </ul>
      {notice !== null && (
        <p role={notice.kind} className={cn("mt-3 font-label text-sm", notice.kind === "alert" ? "text-danger" : "text-foreground-strong")}>
          {notice.text}
        </p>
      )}
    </>
  );
}
