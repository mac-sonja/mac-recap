"use client";

import { ArrowLeft, Check, Eye, Pencil, RefreshCw, RotateCcw, Tag } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from "react";
import { DANGER_ACTION, PRIMARY_ACTION, SECONDARY_ACTION } from "@/app/_components/button-styles";
import { Dialog } from "@/app/_components/dialog";
import type { ActionResult } from "@/app/_lib/action-result";
import { collectionsHref } from "@/app/_lib/routes";
import { TagsFields, invalidFields, refusedFields, type CollectionField, type TagOptions, type TagsValue } from "@/app/(tool)/collections/_components/collection-fields";
import { MAX_TEXT_CHARS, type Page } from "@/modules/generation";
import type { FormatId, RenderAsset } from "@/modules/rendering";
import { GENERATING_REFRESH_MS } from "@/shared/case-status";
import { fill, it } from "@/shared/i18n/it";
import { cn } from "@/shared/utils";
import { Canvas, type CanvasGroup } from "@/app/(wizard)/_components/configurator/canvas";
import { typedText } from "@/app/(wizard)/_components/configurator/in-place-text";
import { findElement } from "@/app/(wizard)/_components/configurator/selection";
import type { InstagramView } from "@/app/(wizard)/_components/configurator/instagram-overlay";
import { StatusMessage, useStatusMessage } from "@/app/(wizard)/_components/configurator/status-message";
import { EYEBROW, ICON_BUTTON } from "@/app/(wizard)/_components/configurator/styles";
import { FormatSwitch } from "@/app/(wizard)/_components/configurator/top-bar";
import { AddCasesDialog } from "./add-cases-dialog";
import {
  collectionSegments,
  EMPTY_VALUES,
  freeTextIn,
  groupOfCase,
  isPostStale,
  normaliseTyped,
  shownPostStatus,
  originalText,
  pageTextEdits,
  partOfKey,
  showsSummary,
  shownPagesOfPart,
  summaryPartKey,
  withAllTextsRestored,
  withCaseMoved,
  withGroupMoved,
  withPageHidden,
  withTextEdit,
  type CollectionCandidate,
  type CollectionGroup,
  type PartKey,
  type ViewEdits,
  type ViewPost,
  type ViewSegment,
} from "./collection-file";
import { TextMarks } from "./collection-marks";
import { CollectionExportButton } from "./collection-export-button";
import { CollectionPagine } from "./collection-pagine";

/** What every items change returns: the collection's new version and its cases in order. */
type Write = ActionResult<{ collectionId: string; version: number; caseIds: string[] }>;

/** What every edit returns (Story 5.11a): the collection's new version. */
type EditWrite = ActionResult<{ collectionId: string; version: number }>;
/** A page of a part, as the edit actions name it. */
interface PageInput {
  collectionId: string;
  expectedVersion: number;
  part: { kind: "case" | "client_intro" | "brand" | "summary"; id: string };
  formatId: string;
  pageKey: string;
}

/** The collection page's server actions (Stories 5.10a, 5.11a), each a compare-and-set on `expectedVersion`. */
export interface CollectionActions {
  moveGroup: (input: { collectionId: string; expectedVersion: number; clientId: string; to: number }) => Promise<Write>;
  moveItem: (input: { collectionId: string; expectedVersion: number; caseId: string; to: number }) => Promise<Write>;
  addItems: (input: { collectionId: string; expectedVersion: number; caseIds: string[] }) => Promise<Write>;
  removeItems: (input: { collectionId: string; expectedVersion: number; caseIds: string[] }) => Promise<Write>;
  retag: (input: { collectionId: string; expectedVersion: number } & TagsValue) => Promise<ActionResult<{ version: number; tags: { businessLines: string[]; industries: string[] } }>>;
  setText: (input: PageInput & { elementId: string; text: string }) => Promise<EditWrite>;
  restoreText: (input: PageInput & { elementId: string }) => Promise<EditWrite>;
  setPageHidden: (input: PageInput & { hidden: boolean }) => Promise<EditWrite>;
  setPageOrder: (input: Omit<PageInput, "pageKey"> & { pageKeys: string[] }) => Promise<EditWrite>;
  /** **Rigenera post**, **Riprova**: a new summary post, its text edits dropped (owner, 2026-12-01). */
  requestPost: (input: { collectionId: string; expectedVersion: number }) => Promise<EditWrite>;
  /** **Approva** (owner 2026-12-14): the creator's draft becomes visible to everyone. */
  approve: (input: { collectionId: string }) => Promise<ActionResult<{ collectionId: string; approvedAt: string }>>;
}

/** How long after the last change the page saves by itself (owner 2026-12-14, as a case's autosave). */
const AUTOSAVE_MS = 800;

export interface CollectionViewProps {
  id: string;
  name: string;
  version: number;
  tags: TagsValue;
  groups: readonly CollectionGroup[];
  /** Story 5.11a: the collection's own edits, laid over the live pages. */
  edits: ViewEdits;
  assets: Readonly<Record<string, RenderAsset>>;
  candidates: readonly CollectionCandidate[];
  tagOptions: TagOptions;
  actions: CollectionActions;
  /**
   * Story 5.10b, what **Esporta** would put in the file: the cases with an approved revision
   * (none: no Esporta) and the "Non disponibile" ones it leaves out (the dialog says how many).
   */
  exportCounts: { available: number; unavailable: number };
  /**
   * The collection's summary post (owner, 2026-12-01), shown in Video and Carosello instead of
   * the cases' pages. Read from props on every refresh (not kept as state): the page polls while
   * it is being written.
   */
  post: ViewPost;
  /** Whether its creator approved it (everyone sees it); false while it is their draft. */
  approved: boolean;
  /** How long after the last change it saves, in ms (tests shorten it). */
  autosaveDelay?: number;
}

const noop = () => {};
const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

/**
 * The canvas groups of a format's segments: each with its heading, an unavailable case with its
 * note. A hidden page leaves the canvas (no strip in its place): Pagine keeps it, faded, with
 * **Mostra**. A run whose every page is hidden (MAC's intro or outro) leaves it too.
 */
function canvasGroupsOf(segments: readonly ViewSegment[], groups: readonly CollectionGroup[]): CanvasGroup[] {
  const copy = it.collection;
  return segments
    .filter((s) => s.kind === "unavailable" || s.pages.length > 0)
    .map((s) => {
      const group = groups.find((g) => g.clientId === s.clientId);
      const c = s.caseId === undefined ? undefined : group?.cases.find((x) => x.caseId === s.caseId);
      const label =
        s.kind === "summary"
          ? copy.canvas.summary
          : s.kind === "brand_intro"
          ? copy.canvas.brandIntro
          : s.kind === "brand_outro"
            ? copy.canvas.brandOutro
            : s.kind === "intro"
              ? fill(copy.canvas.intro, { client: group?.clientName ?? "" })
              : s.kind === "closing"
                ? fill(copy.canvas.closing, { client: group?.clientName ?? "" })
                : fill(copy.canvas.case, { code: c?.code ?? "", name: c?.name ?? "" });
      return {
        key: s.key,
        label,
        template: s.template,
        values: s.values,
        pages: s.pages,
        ...(s.kind === "unavailable" ? { empty: `${copy.pages.unavailable}. ${copy.pages.unavailableNote}` } : {}),
      };
    });
}

/** The block of `page` holding element `elementId`, for the selection frame around a text being typed in. */
function blockOf(page: Page, elementId: string): string | undefined {
  return page.blocks.find((b) => findElement(b.elements, elementId) !== undefined)?.blockId;
}

/** What the page shows: the projects' order and the collection's edits. */
interface Shown {
  groups: readonly CollectionGroup[];
  edits: ViewEdits;
}

/** An unsaved change: what the page shows once it is made, how **Salva** writes it, and what a refusal says. */
interface Draft {
  next: Shown;
  save: (expectedVersion: number) => Promise<ActionResult<{ version: number }>>;
  failed: (code: string | null) => string;
}

/** A failure message kept across the remount a re-read causes (the page is keyed on the version). */
const carriedKey = (collectionId: string) => `mac-collection-message:${collectionId}`;
/** How long a carried message waits for the page to come back. */
const CARRY_MS = 15_000;
function carryMessage(collectionId: string, text: string) {
  try {
    window.sessionStorage.setItem(carriedKey(collectionId), JSON.stringify({ text, at: Date.now() }));
  } catch {
    // No storage: the message was said once already.
  }
}
function takeCarriedMessage(collectionId: string): string | null {
  try {
    const raw = window.sessionStorage.getItem(carriedKey(collectionId));
    if (raw === null) return null;
    window.sessionStorage.removeItem(carriedKey(collectionId));
    const { text, at } = JSON.parse(raw) as { text: unknown; at: unknown };
    return typeof text === "string" && typeof at === "number" && Date.now() - at < CARRY_MS ? text : null;
  } catch {
    return null;
  }
}

/** Whether a write was refused because the collection changed elsewhere (or went). */
const isStale = (code: string | null) => code === "STALE_COLLECTION" || code === "COLLECTION_NOT_FOUND";

/**
 * One collection (Story 5.10a) in the configurator's file view: the top bar (back to Raccolte, the name, the format switch,
 * Anteprima, the tags with **Modifica tag**), the canvas with each client's group as
 * `composeParts` lays it out by default, and **Pagine** to arrange it. Pages are the cases' live
 * approved revisions, drawn as they are now.
 *
 * Changes made on the page (texts, show/hide, project moves, **Ripristina tutti i testi**) show at
 * once and wait, unsaved, for **Salva** (owner 2026-12-01), which writes them in the order they
 * were made with the collection's version (compare-and-set), each naming the version the one
 * before returned. A refusal stops there, reads the page again (what got written stays) and says
 * what failed. Leaving with unsaved changes asks first (a link, the back arrow; the browser's own
 * prompt on a reload). Adding and removing cases, **Salva tag** and **Esporta** first offer to
 * save what is unsaved (**Salva e continua**), then act on the collection as saved: adding and
 * removing read the page again (a client's intro may appear or go). Removing the last case is
 * refused. **Esporta** (Story 5.10b) opens the export dialog of a case and a client pack.
 *
 * Story 5.11a, edits stored in the collection only (no revision, client or intro is written):
 * a double-click on a free text opens it in place, and leaving it (or Enter on a one-line text)
 * saves the collection's words, marked "Modificato in questa raccolta" with **Ripristina testo
 * originale** ("Il testo originale è cambiato" with **Vedi originale** and **Usa originale** when
 * the original changed since). A client or case field, an image or a logo opens nothing. MAC's
 * intro and outro (Presentazione) are a part too: only their "Our projects" title takes words.
 * In **Pagine** each page has an eye button (**Nascondi** / **Mostra**): a hidden page leaves the
 * canvas and the file, and stays in Pagine, faded; a part keeps at least one page. Single pages
 * don't move; an order saved before stays applied.
 */
export function CollectionView({
  id,
  name,
  version,
  tags: initialTags,
  groups: initialGroups,
  edits: initialEdits,
  assets,
  candidates,
  tagOptions,
  actions,
  exportCounts,
  post,
  approved: initialApproved,
  autosaveDelay = AUTOSAVE_MS,
}: CollectionViewProps) {
  const router = useRouter();
  const [message, say] = useStatusMessage();
  const [groups, setGroups] = useState(initialGroups);
  const [edits, setEdits] = useState(initialEdits);
  /** The free text open for typing, by its shown page's key. */
  const [editing, setEditing] = useState<{ pageKey: string; elementId: string } | null>(null);
  /** The open text's session (with the format it was opened in) and the words typed so far; null when none is open. */
  const session = useRef<{ pageKey: string; elementId: string; formatId: FormatId; typed: string | null } | null>(null);
  const [tags, setTags] = useState(initialTags);
  const [formatId, setFormatId] = useState<FormatId>("presentazione_16_9");
  const [preview, setPreview] = useState(false);
  const [slide, setSlide] = useState(0);
  const [instagram, setInstagram] = useState<InstagramView>("off");
  const [animateTexts, setAnimateTexts] = useState(true);
  const [removing, setRemoving] = useState<string | null>(null);
  const [removePending, setRemovePending] = useState(false);
  const [adding, setAdding] = useState(false);
  const [tagging, setTagging] = useState(false);
  const canvasRef = useRef<HTMLElement | null>(null);

  /** The version the server last confirmed: every write names it. */
  const versionRef = useRef(version);
  /** The order and edits the server last confirmed: a failed **Salva** puts them back. */
  const confirmed = useRef<Shown>({ groups: initialGroups, edits: initialEdits });
  /** The unsaved changes, in the order they were made. */
  const drafts = useRef<Draft[]>([]);
  const [unsaved, setUnsaved] = useState(0);
  /** The **Salva** running, if any: a second press waits for it. */
  const saving = useRef<Promise<boolean> | null>(null);
  const [savePending, setSavePending] = useState(false);
  /** "Salva e continua?": answered with whether the action goes on. */
  const [asking, setAsking] = useState(false);
  const [askPending, setAskPending] = useState(false);
  const askAnswer = useRef<((go: boolean) => void) | null>(null);
  /** The answer, handed over once the question has closed (only one dialog shows at a time). */
  const afterAsk = useRef<(() => void) | null>(null);
  /** Where a link would take the page while changes are unsaved ("Uscire senza salvarle?"). */
  /** Where leaving would take the page while changes are unsaved: a link's path, or back in the browser's history. */
  const [leaving, setLeaving] = useState<{ to: string } | { back: true } | null>(null);
  /** The extra history entry pushed while changes are unsaved, so the browser's Back asks first. */
  const onSentinel = useRef(false);
  /** Leaving was confirmed: nothing asks again on the way out. */
  const leaveNow = useRef(false);
  const [tagDraft, setTagDraft] = useState<TagsValue | null>(null);
  const [approved, setApproved] = useState(initialApproved);
  const [approvePending, setApprovePending] = useState(false);
  /** The autosave's timer, restarted by every change. */
  const autosave = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The latest `saveAll`, for the timer (it closes over an older render otherwise). */
  const saveAllRef = useRef<() => Promise<boolean>>(() => Promise.resolve(true));
  const [resetting, setResetting] = useState(false);

  const summaryKey = summaryPartKey(id);
  const postPart = post.status === "ready" ? post.part : null;
  /** Video and Carosello show the collection's summary post (owner, 2026-12-01); Presentazione the cases. */
  const summaryMode = showsSummary(formatId);
  const segments = useMemo(
    () => collectionSegments(groups, formatId, edits, { partKey: summaryKey, part: postPart }),
    [groups, formatId, edits, summaryKey, postPart],
  );
  /** Every page of the format (hidden ones included) by its shown key, with its run. */
  const pageInfo = useMemo(() => new Map(segments.flatMap((s) => s.entries.map((e) => [e.page.pageKey, { segment: s, entry: e }] as const))), [segments]);
  const pages = useMemo<Page[]>(() => segments.flatMap((s) => s.pages), [segments]);
  const caseCount = groups.reduce((n, g) => n + g.cases.length, 0);
  const sectorLabel = (key: string) => tagOptions.sectors.find((s) => s.key === key)?.label ?? key;

  /** Whether anything waits for **Salva** (a text being typed in counts). */
  const hasUnsaved = useCallback(() => drafts.current.length > 0 || session.current?.typed != null, []);

  /** Shows `next` at once; `save` writes it on **Salva**, after the changes made before it. */
  const draft = (next: Partial<Shown>, save: Draft["save"], failed: Draft["failed"]) => {
    const shown = { groups: next.groups ?? groups, edits: next.edits ?? edits };
    if (next.groups !== undefined) setGroups(next.groups);
    if (next.edits !== undefined) setEdits(next.edits);
    drafts.current = [...drafts.current, { next: shown, save, failed }];
    setUnsaved(drafts.current.length);
    scheduleAutosave();
  };

  /**
   * Autosave (owner 2026-12-14): the changes write themselves shortly after the last one. A text
   * still being typed in waits: its words become a change, and a save, when it ends.
   */
  function scheduleAutosave() {
    if (autosave.current !== null) clearTimeout(autosave.current);
    autosave.current = setTimeout(() => {
      autosave.current = null;
      if (session.current !== null) return;
      void saveAllRef.current();
    }, autosaveDelay);
  }
  useEffect(
    () => () => {
      if (autosave.current !== null) clearTimeout(autosave.current);
    },
    [],
  );

  /**
   * **Salva**: writes the unsaved changes in order, each with the version the one before returned.
   * Resolves true once all are written. A refusal stops there: the page shows what got written,
   * reads it again and says what failed (a stale collection, the stale message).
   */
  const saveAll = (): Promise<boolean> => {
    if (saving.current !== null) return saving.current;
    finishOpenEdit();
    const batch = drafts.current;
    if (batch.length === 0) return Promise.resolve(true);
    setSavePending(true);
    const run = (async () => {
      try {
        for (const entry of batch) {
          let result: ActionResult<{ version: number }> | null;
          try {
            result = await entry.save(versionRef.current);
          } catch {
            result = null;
          }
          if (result?.ok === true) {
            versionRef.current = result.value.version;
            confirmed.current = entry.next;
            continue;
          }
          drafts.current = [];
          setUnsaved(0);
          setGroups(confirmed.current.groups);
          setEdits(confirmed.current.edits);
          const code = result?.ok === false ? result.error.code : null;
          const failure = isStale(code) ? it.collections.stale : entry.failed(code);
          say(failure);
          // A new version read again remounts the page (keyed on it): the message is said again there.
          if (isStale(code) || versionRef.current !== version) carryMessage(id, failure);
          router.refresh();
          return false;
        }
        // Changes made while it ran are saved next.
        drafts.current = drafts.current.slice(batch.length);
        setUnsaved(drafts.current.length);
        if (drafts.current.length > 0) scheduleAutosave();
        return true;
      } finally {
        saving.current = null;
        setSavePending(false);
      }
    })();
    saving.current = run;
    return run;
  };

  useEffect(() => {
    saveAllRef.current = saveAll;
  });

  /** **Approva**: saves what is pending, then makes the collection visible to everyone. */
  const approve = async () => {
    if (approved || approvePending) return;
    setApprovePending(true);
    try {
      if (!(await saveAll())) return;
      let result: Awaited<ReturnType<CollectionActions["approve"]>> | null;
      try {
        result = await actions.approve({ collectionId: id });
      } catch {
        result = null;
      }
      if (result?.ok === true) {
        setApproved(true);
        say(it.collection.approve.done);
        router.refresh();
      } else {
        say(result?.ok === false && isStale(result.error.code) ? it.collections.stale : it.collection.approve.failed);
      }
    } finally {
      setApprovePending(false);
    }
  };

  /**
   * Before an action that works on the collection as saved: with nothing unsaved it goes on at
   * once (true); otherwise "Salvarle prima di continuare?" — **Salva e continua** resolves true
   * once **Salva** went through, **Annulla** (or a failed Salva) false.
   */
  const askFirst = (): true | Promise<boolean> => {
    if (!hasUnsaved()) return true;
    return new Promise<boolean>((resolve) => {
      askAnswer.current = resolve;
      setAsking(true);
    });
  };
  const answerAsk = async (save: boolean) => {
    const answer = askAnswer.current;
    if (answer === null || askPending) return;
    let go = false;
    if (save) {
      setAskPending(true);
      go = await saveAll();
      setAskPending(false);
    }
    askAnswer.current = null;
    afterAsk.current = () => answer(go);
    setAsking(false);
  };
  useEffect(() => {
    if (asking || afterAsk.current === null) return;
    const answer = afterAsk.current;
    afterAsk.current = null;
    answer();
  }, [asking]);

  // Leaving with unsaved changes: the browser asks on a reload or a closed tab, the page on a link.
  // A text open for typing counts too: its words are not in the drafts until it ends.
  const dirty = unsaved > 0 || editing !== null;
  useEffect(() => {
    const carried = takeCarriedMessage(id);
    if (carried !== null) say(carried);
  }, [id, say]);
  useEffect(() => {
    if (!dirty) return;
    // The browser's Back or Forward: one extra entry of this page takes the step, then the page asks.
    if (!onSentinel.current) {
      window.history.pushState(window.history.state, "", window.location.href);
      onSentinel.current = true;
    }
    const onPopState = () => {
      if (leaveNow.current) return;
      onSentinel.current = false;
      setLeaving({ back: true });
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [dirty]);
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || link.hasAttribute("download") || (link.target !== "" && link.target !== "_self")) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin || !hasUnsaved()) return;
      event.preventDefault();
      event.stopPropagation();
      setLeaving({ to: `${url.pathname}${url.search}${url.hash}` });
    };
    // Captured before the link's own handler (next/link) runs.
    window.addEventListener("click", onClick, true);
    return () => window.removeEventListener("click", onClick, true);
  }, [hasUnsaved]);

  const move = (next: readonly CollectionGroup[], save: (expectedVersion: number) => Promise<Write>) => draft({ groups: next }, save, () => it.collection.orderFailed);

  const moveGroup = (clientId: string, to: number) => {
    const next = withGroupMoved(groups, clientId, to);
    if (next === groups) return;
    const group = next.find((g) => g.clientId === clientId)!;
    say(fill(it.collection.pages.moved, { name: group.clientName, n: next.indexOf(group) + 1, total: next.length }));
    move(next, (expectedVersion) => actions.moveGroup({ collectionId: id, expectedVersion, clientId, to: next.indexOf(group) }));
  };
  const moveCase = (caseId: string, to: number) => {
    const next = withCaseMoved(groups, caseId, to);
    if (next === groups) return;
    const group = groupOfCase(next, caseId)!;
    const at = group.cases.findIndex((c) => c.caseId === caseId);
    say(fill(it.collection.pages.moved, { name: group.cases[at]!.name, n: at + 1, total: group.cases.length }));
    move(next, (expectedVersion) => actions.moveItem({ collectionId: id, expectedVersion, caseId, to: at }));
  };

  // Story 5.11a: the collection's own edits.

  /** The page input of a part's page, as the edit actions take it. */
  const pageInput = (partKey: PartKey, pageFormat: string, pageKey: string, expectedVersion: number) => ({
    collectionId: id,
    expectedVersion,
    part: partOfKey(partKey),
    formatId: pageFormat,
    pageKey,
  });

  /** A free text double-clicked: it opens for typing; a field, an image or a logo opens nothing. */
  const requestEdit = (pageKey: string, elementId: string) => {
    const info = pageInfo.get(pageKey);
    if (info === undefined || freeTextIn(info.entry.page, elementId) === null) return;
    session.current = { pageKey, elementId, formatId, typed: null };
    setEditing({ pageKey, elementId });
  };

  /**
   * The open text left (blur, Enter on one line, Esc, or the format or Anteprima switched): its
   * words, normalised, become an unsaved change when they changed. Blank words are not saved
   * (the shown words come back). An edit whose original changed is saved again even with the same
   * words: its original is taken as read now. Only the session's own end counts: a second end of
   * the same session (focus leaving after a switch already saved it) does nothing.
   */
  const finishEdit = (pageKey: string, elementId: string) => {
    const open = session.current;
    if (open === null || open.pageKey !== pageKey || open.elementId !== elementId) return;
    session.current = null;
    setEditing(null);
    const info = open.formatId === formatId ? pageInfo.get(pageKey) : undefined;
    if (info === undefined) return;
    const { segment, entry } = info;
    const shown = freeTextIn(entry.page, elementId);
    if (shown === null) return;
    const text = open.typed === null ? shown : normaliseTyped(open.typed);
    const ref = { partKey: segment.partKey, formatId, pageKey: entry.pageKey, elementId };
    const changedOriginal = pageTextEdits(edits, segment.partKey, formatId, entry.pageKey).some((t) => t.elementId === elementId && t.originalChanged);
    if (text.trim() === "") return;
    if (text === shown && !changedOriginal) return;
    if (text.length > MAX_TEXT_CHARS) {
      // The page is drawn again from the saved words.
      say(fill(it.collection.edits.textTooLong, { max: MAX_TEXT_CHARS }));
      return;
    }
    if (text === originalText(groups, segment.partKey, formatId, entry.pageKey, elementId, postPart)) {
      draft(
        { edits: withTextEdit(edits, ref, null) },
        (v) => actions.restoreText({ ...pageInput(segment.partKey, formatId, entry.pageKey, v), elementId }),
        () => it.collection.edits.textFailed,
      );
      return;
    }
    draft(
      { edits: withTextEdit(edits, ref, text) },
      (v) => actions.setText({ ...pageInput(segment.partKey, formatId, entry.pageKey, v), elementId, text }),
      (code) => (code === "TEXT_NOT_EDITABLE" ? it.collection.edits.notEditable : it.collection.edits.textFailed),
    );
  };

  /** Ends the open text, if any, before the canvas changes under it (a format or Anteprima switch, Salva). */
  function finishOpenEdit() {
    const open = session.current;
    if (open !== null) finishEdit(open.pageKey, open.elementId);
  }

  /** **Ripristina testo originale** / **Usa originale**: the collection's words go. */
  const restoreText = (segment: ViewSegment, pageKey: string, elementId: string) =>
    draft(
      { edits: withTextEdit(edits, { partKey: segment.partKey, formatId, pageKey, elementId }, null) },
      (v) => actions.restoreText({ ...pageInput(segment.partKey, formatId, pageKey, v), elementId }),
      () => it.collection.edits.restoreFailed,
    );

  /** **Ripristina tutti i testi**, confirmed: every text back to its original (all parts and formats), each restore an unsaved change. */
  const restoreAllTexts = () => {
    const { edits: next, restores } = withAllTextsRestored(edits);
    let step = edits;
    const added: Draft[] = restores.map((ref) => {
      step = withTextEdit(step, ref, null);
      return {
        next: { groups, edits: step },
        save: (v) => actions.restoreText({ ...pageInput(ref.partKey, ref.formatId, ref.pageKey, v), elementId: ref.elementId }),
        failed: () => it.collection.edits.restoreFailed,
      };
    });
    setEdits(next);
    drafts.current = [...drafts.current, ...added];
    setUnsaved(drafts.current.length);
    scheduleAutosave();
  };

  /** **Nascondi** (`hidden`) or **Mostra** on a page of a run (MAC's pages too); a part keeps at least one page. */
  const setPageHidden = (segmentKey: string, pageKey: string, hidden: boolean) => {
    const segment = segments.find((s) => s.key === segmentKey);
    if (segment === undefined) return;
    if (hidden && shownPagesOfPart(segments, segment.partKey) <= 1) {
      say(it.collection.edits.lastPage);
      return;
    }
    draft(
      { edits: withPageHidden(edits, { partKey: segment.partKey, formatId, pageKey }, hidden) },
      (v) => actions.setPageHidden({ ...pageInput(segment.partKey, formatId, pageKey, v), hidden }),
      (code) => (code === "COLLECTION_LAST_PAGE" ? it.collection.edits.lastPage : hidden ? it.collection.edits.hideFailed : it.collection.edits.showFailed),
    );
  };

  const canvasGroups = canvasGroupsOf(segments, groups);

  /** The marks under a page's texts with the collection's words. */
  const pageExtras = (pageKey: string, host: RefObject<HTMLElement | null>) => {
    const info = pageInfo.get(pageKey);
    if (info === undefined) return null;
    const { segment, entry } = info;
    const marks = pageTextEdits(edits, segment.partKey, formatId, entry.pageKey)
      .filter((t) => freeTextIn(entry.page, t.elementId) !== null)
      .map((t) => ({
        elementId: t.elementId,
        originalChanged: t.originalChanged,
        original: originalText(groups, segment.partKey, formatId, entry.pageKey, t.elementId, postPart),
        onRestore: () => restoreText(segment, entry.pageKey, t.elementId),
      }));
    return marks.length === 0 ? null : <TextMarks host={host} marks={marks} />;
  };

  /** Enter on a one-line text saves it (it leaves the text); on a text of several lines it adds a line. */
  const onCanvasKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    const target = event.target;
    if (!(target instanceof HTMLElement) || !target.hasAttribute("contenteditable")) return;
    if (typedText(target).includes("\n")) return;
    event.preventDefault();
    event.stopPropagation();
    target.blur();
  };

  const editingPage = editing === null ? undefined : pageInfo.get(editing.pageKey)?.entry.page;
  const editingBlock = editing === null || editingPage === undefined ? undefined : blockOf(editingPage, editing.elementId);

  /** A write that changes what the page reads (after any Salva running), then the page read again. */
  const writeThenRefresh = async (write: (expectedVersion: number) => Promise<Write>): Promise<Write | null> => {
    if (saving.current !== null) await saving.current;
    let result: Write | null;
    try {
      result = await write(versionRef.current);
    } catch {
      result = null;
    }
    if (result?.ok === true) {
      versionRef.current = result.value.version;
      router.refresh();
    } else if (result?.ok === false && (result.error.code === "STALE_COLLECTION" || result.error.code === "COLLECTION_NOT_FOUND")) {
      router.refresh();
    }
    return result;
  };

  // The post is being written: the page reads it again every few seconds until it is ready or failed.
  // A post generating past its limit (its job lost) shows as failed: the polling stops, Riprova shows.
  const [now, setNow] = useState(() => Date.now());
  const postStatus = shownPostStatus(post, now);
  useEffect(() => {
    if (postStatus !== "generating") return;
    const timer = setInterval(() => {
      setNow(Date.now());
      router.refresh();
    }, GENERATING_REFRESH_MS);
    return () => clearInterval(timer);
  }, [postStatus, router]);

  const [regenerating, setRegenerating] = useState(false);
  const [requestPending, setRequestPending] = useState(false);
  const stalePost = isPostStale(post, groups, tags);
  /**
   * **Rigenera post** (confirmed), **Riprova**, **Scrivi il post**: a new post asked for with the
   * collection's version, after offering to save what is unsaved; then the page is read again.
   */
  const requestPost = async () => {
    if (requestPending) return;
    if (!(await askFirst())) return;
    if (saving.current !== null) await saving.current;
    setRequestPending(true);
    let result: EditWrite | null;
    try {
      result = await actions.requestPost({ collectionId: id, expectedVersion: versionRef.current });
    } catch {
      result = null;
    }
    setRequestPending(false);
    if (result?.ok === true) {
      versionRef.current = result.value.version;
      // The post's text edits, hidden pages and page orders went with it (the version stays): drop them here too.
      const withoutPostTexts = (e: ViewEdits): ViewEdits => ({
        texts: e.texts.filter((t) => t.partKey !== summaryKey),
        hidden: e.hidden.filter((h) => h.partKey !== summaryKey),
        orders: e.orders.filter((o) => o.partKey !== summaryKey),
      });
      confirmed.current = { ...confirmed.current, edits: withoutPostTexts(confirmed.current.edits) };
      setEdits(withoutPostTexts);
      router.refresh();
      return;
    }
    const code = result?.ok === false ? result.error.code : null;
    if (isStale(code)) router.refresh();
    say(isStale(code) ? it.collections.stale : it.collection.post.requestFailed);
  };

  const askRemove = (caseId: string) => {
    if (caseCount <= 1) {
      say(it.collection.remove.last);
      return;
    }
    setRemoving(caseId);
  };
  const remove = async () => {
    if (removing === null || removePending) return;
    const caseId = removing;
    if (hasUnsaved()) {
      // One dialog at a time: the question takes this one's place.
      setRemoving(null);
      if (!(await askFirst())) return;
    }
    setRemovePending(true);
    const result = await writeThenRefresh((expectedVersion) => actions.removeItems({ collectionId: id, expectedVersion, caseIds: [caseId] }));
    setRemovePending(false);
    setRemoving(null);
    if (result?.ok === true) return;
    const code = result?.ok === false ? result.error.code : null;
    say(code === "COLLECTION_LAST_ITEM" ? it.collection.remove.last : code === "STALE_COLLECTION" ? it.collections.stale : it.collection.remove.failed);
  };
  const add = async (caseIds: string[]): Promise<string | null> => {
    if (hasUnsaved()) {
      // One dialog at a time: the question takes this one's place, which comes back with a refusal.
      setAdding(false);
      if (!(await askFirst())) {
        // Back to the dialog with the cases picked (a non-null answer keeps them).
        setAdding(true);
        return "";
      }
      const error = await addNow(caseIds);
      if (error !== null) setAdding(true);
      return error;
    }
    return addNow(caseIds);
  };
  const addNow = async (caseIds: string[]): Promise<string | null> => {
    const result = await writeThenRefresh((expectedVersion) => actions.addItems({ collectionId: id, expectedVersion, caseIds }));
    if (result?.ok === true) return null;
    const code = result?.ok === false ? result.error.code : null;
    return code === "COLLECTION_FULL"
      ? it.collection.add.full
      : code === "CASE_NOT_COLLECTABLE"
        ? it.collection.add.notCollectable
        : code === "STALE_COLLECTION"
          ? it.collections.stale
          : it.collection.add.failed;
  };

  /** **Salva tag**: resolves to null when saved, the refused fields, or a failure to show. */
  const retag = async (next: TagsValue): Promise<null | CollectionField[] | string> => {
    if (saving.current !== null) await saving.current;
    let result: Awaited<ReturnType<CollectionActions["retag"]>> | null;
    try {
      result = await actions.retag({ collectionId: id, expectedVersion: versionRef.current, ...next });
    } catch {
      result = null;
    }
    if (result?.ok === true) {
      versionRef.current = result.value.version;
      setTags(next);
      return null;
    }
    if (result?.ok === false && result.error.code === "INVALID_INPUT") {
      const fields = refusedFields(result.error.fields);
      return fields.length > 0 ? fields : it.collection.tags.failed;
    }
    if (result?.ok === false && isStale(result.error.code)) {
      router.refresh();
      return it.collections.stale;
    }
    return it.collection.tags.failed;
  };

  const removingCase = removing === null ? undefined : groupOfCase(groups, removing)?.cases.find((c) => c.caseId === removing);
  const selectSegment = (key: string) =>
    canvasRef.current?.querySelector(`[data-canvas-group="${key}"]`)?.scrollIntoView?.({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" });
  const pickFormat = (next: FormatId) => {
    finishOpenEdit();
    setFormatId(next);
    setSlide(0);
  };

  /** "Uscire senza salvarle?" answered Annulla: after the browser's Back, its extra entry comes back. */
  const stayHere = () => {
    if (leaving !== null && "back" in leaving && !onSentinel.current) {
      window.history.pushState(window.history.state, "", window.location.href);
      onSentinel.current = true;
    }
    setLeaving(null);
  };

  const previewLabel = preview ? it.configurator.preview.leave : it.configurator.preview.enter;
  return (
    <div className="flex h-dvh flex-col bg-surface text-foreground">
      <p className="m-auto max-w-prose p-8 text-center font-body text-base text-foreground lg:hidden">{it.collection.narrowScreen}</p>
      <div className="hidden min-h-0 flex-1 flex-col lg:flex">
        <header className="grid h-14 shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4 border-b border-border bg-surface-sidebar px-3">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              href={collectionsHref()}
              aria-label={it.collection.back}
              className="grid size-8 shrink-0 place-items-center rounded-full text-foreground transition-[background-color,transform] duration-150 hover:bg-surface-hover active:scale-[0.94]"
            >
              <ArrowLeft aria-hidden="true" className="size-[18px]" />
            </Link>
            <h1 className="ml-1 min-w-0 truncate font-label text-sm font-semibold text-foreground-strong">{name}</h1>
            <span className="shrink-0 font-label text-xs text-foreground-muted tabular-nums">{fill(it.collection.count, { n: caseCount })}</span>
          </div>
          <div className="flex items-center gap-2">
            <FormatSwitch formatId={formatId} onFormat={pickFormat} />
            <button
              type="button"
              aria-pressed={preview}
              aria-label={previewLabel}
              title={previewLabel}
              onClick={() => {
                finishOpenEdit();
                setPreview(!preview);
                setSlide(0);
              }}
              className={cn(ICON_BUTTON, "size-8 bg-surface-raised text-foreground shadow-control aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:hover:bg-primary-hover")}
            >
              {preview ? <Pencil aria-hidden="true" className="size-4" /> : <Eye aria-hidden="true" className="size-4" />}
            </button>
          </div>
          <div className="flex min-w-0 items-center justify-end gap-2">
            <ul aria-label={it.collection.tags.label} className="flex min-w-0 flex-wrap justify-end gap-1 overflow-hidden" style={{ maxHeight: "1.75rem" }}>
              {tags.businessLines.map((line) => (
                <li key={line} className="inline-flex items-center rounded-full bg-surface-control px-2 py-0.5 font-label text-xs text-foreground">
                  {it.businessLines[line]}
                </li>
              ))}
              {tags.industries.map((key) => (
                <li key={key} className="inline-flex items-center rounded-full bg-surface-selected px-2 py-0.5 font-label text-xs text-foreground">
                  {sectorLabel(key)}
                </li>
              ))}
            </ul>
            <button type="button" onClick={() => setTagging(true)} className={cn(SECONDARY_ACTION, "h-8 shrink-0 px-3")}>
              <Tag aria-hidden="true" className="size-3.5" />
              {it.collection.tags.edit}
            </button>
            {summaryMode && postStatus !== "generating" && postStatus !== "missing" && (
              <button type="button" aria-disabled={requestPending || undefined} onClick={() => setRegenerating(true)} className={cn(SECONDARY_ACTION, "h-8 shrink-0 px-3")}>
                <RefreshCw aria-hidden="true" className="size-3.5" />
                {it.collection.post.regenerate}
              </button>
            )}
            <CollectionExportButton
              collectionId={id}
              name={name}
              availableCount={exportCounts.available}
              unavailableCount={exportCounts.unavailable}
              currentFormat={formatId}
              onBeforeOpen={askFirst}
            />
            <span aria-live="polite" data-save-state={savePending ? "saving" : dirty ? "pending" : "saved"} className="shrink-0 font-label text-xs whitespace-nowrap text-foreground-muted">
              {savePending ? it.collection.save.saving : dirty ? it.collection.save.unsaved : it.collection.save.savedState}
            </span>
            {edits.texts.length > 0 && (
              // Icon only where the bar is narrow; its name stays the same.
              <button
                type="button"
                aria-label={it.collection.resetTexts.button}
                title={it.collection.resetTexts.button}
                onClick={() => setResetting(true)}
                className={cn(SECONDARY_ACTION, "h-8 shrink-0 px-2.5 2xl:px-3")}
              >
                <RotateCcw aria-hidden="true" className="size-3.5" />
                <span className="hidden 2xl:inline">{it.collection.resetTexts.button}</span>
              </button>
            )}
            {approved ? (
              <span data-approved className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-surface-control px-3 font-label text-xs font-medium text-foreground">
                <Check aria-hidden="true" className="size-3.5" />
                {it.collection.approve.approved}
              </span>
            ) : (
              <button
                type="button"
                title={it.collection.approve.hint}
                aria-disabled={approvePending || undefined}
                aria-busy={approvePending || undefined}
                onClick={() => void approve()}
                className={cn(PRIMARY_ACTION, "h-8 shrink-0 px-4 aria-disabled:opacity-60")}
              >
                {it.collection.approve.button}
              </button>
            )}
          </div>
        </header>

        <main className="grid min-h-0 flex-1" style={{ gridTemplateColumns: `minmax(0,1fr) ${preview ? "0px" : "280px"}`, gridTemplateRows: "minmax(0,1fr)" }}>
          <div className="relative flex min-h-0 flex-col" onKeyDownCapture={onCanvasKeyDown}>
            <StatusMessage message={message} />
            {summaryMode && stalePost && !preview && (
              <div role="note" data-post-stale className="flex shrink-0 items-center gap-3 border-b border-border bg-surface-raised px-4 py-2">
                <p className="min-w-0 flex-1 font-body text-sm text-foreground">{it.collection.post.stale}</p>
                <button type="button" aria-disabled={requestPending || undefined} onClick={() => setRegenerating(true)} className={cn(SECONDARY_ACTION, "h-8 shrink-0 px-3")}>
                  {it.collection.post.regenerate}
                </button>
              </div>
            )}
            {summaryMode && postStatus !== "ready" ? (
              <PostState status={postStatus} pending={requestPending} onRequest={() => void requestPost()} />
            ) : (
              <div className="relative min-h-0 flex-1">
                <Canvas
                  formatId={formatId}
                  template={segments[0]?.template ?? ""}
                  pages={pages}
                  groups={canvasGroups}
                  assets={assets}
                  values={segments[0]?.values ?? EMPTY_VALUES}
                  selection={editing === null || editingBlock === undefined ? null : { pageKey: editing.pageKey, blockId: editingBlock, elementId: editing.elementId }}
                  onSelect={noop}
                  onPageInView={noop}
                  trial={false}
                  scrollRef={canvasRef}
                  preview={preview}
                  slide={slide}
                  onStep={(delta) => setSlide((current) => Math.max(0, Math.min(pages.length - 1, current + delta)))}
                  instagram={instagram}
                  onInstagram={setInstagram}
                  caption={name}
                  animateTexts={animateTexts}
                  onAnimateTexts={setAnimateTexts}
                  reducedMotion={reducedMotion()}
                  editable={!preview}
                  editing={preview ? null : editing}
                  onEditRequest={requestEdit}
                  onTextInput={(pageKey, elementId, text) => {
                    const open = session.current;
                    if (open !== null && open.pageKey === pageKey && open.elementId === elementId) open.typed = text;
                  }}
                  onTextDone={finishEdit}
                  pageExtras={pageExtras}
                />
              </div>
            )}
          </div>
          <aside aria-label={it.collection.pages.label} hidden={preview} className="flex min-h-0 flex-col border-l border-border bg-surface-sidebar">
            <p className={cn(EYEBROW, "shrink-0 border-b border-border px-3.5 pt-3.5 pb-2.5")}>{it.collection.pages.label}</p>
            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              <CollectionPagine
                formatId={formatId}
                groups={groups}
                segments={segments}
                assets={assets}
                onSelect={selectSegment}
                onMoveGroup={moveGroup}
                onMoveCase={moveCase}
                onRemove={askRemove}
                onAdd={() => setAdding(true)}
                onPageHidden={setPageHidden}
                onRefused={say}
                summary={summaryMode ? { status: postStatus } : undefined}
              />
            </div>
          </aside>
        </main>
      </div>

      <Dialog
        open={removing !== null}
        onClose={() => {
          if (!removePending) setRemoving(null);
        }}
        title={fill(it.collection.remove.title, { name: removingCase?.name ?? "" })}
        description={it.collection.remove.description}
        actions={
          <>
            <button
              type="button"
              data-autofocus
              onClick={() => {
                if (!removePending) setRemoving(null);
              }}
              className={SECONDARY_ACTION}
            >
              {it.collection.remove.cancel}
            </button>
            <button type="button" aria-disabled={removePending || undefined} onClick={() => void remove()} className={DANGER_ACTION}>
              {it.collection.remove.confirm}
            </button>
          </>
        }
      />
      <AddCasesDialog open={adding} onClose={() => setAdding(false)} candidates={candidates} tags={tags} onAdd={add} />
      <TagsDialog
        key={tagging ? "open" : "closed"}
        open={tagging}
        tags={tagDraft ?? tags}
        options={tagOptions}
        onClose={() => {
          setTagging(false);
          setTagDraft(null);
        }}
        onSave={async (next) => {
          if (hasUnsaved()) {
            // One dialog at a time: the question takes this one's place; a refusal is said on the page.
            setTagging(false);
            if (!(await askFirst())) {
              // Back to the dialog with the tags as edited (a non-null answer keeps it open).
              setTagDraft(next);
              setTagging(true);
              return "";
            }
            const outcome = await retag(next);
            if (outcome !== null) say(typeof outcome === "string" ? outcome : it.collection.tags.failed);
            return null;
          }
          return retag(next);
        }}
      />
      <Dialog
        open={asking}
        onClose={() => void answerAsk(false)}
        title={it.collection.save.askTitle}
        actions={
          <>
            <button type="button" data-autofocus onClick={() => void answerAsk(false)} className={SECONDARY_ACTION}>
              {it.collection.save.cancel}
            </button>
            <button type="button" aria-disabled={askPending || undefined} onClick={() => void answerAsk(true)} className={cn(PRIMARY_ACTION, "aria-disabled:opacity-60")}>
              {it.collection.save.saveAndContinue}
            </button>
          </>
        }
      />
      <Dialog
        open={leaving !== null}
        onClose={() => stayHere()}
        title={it.collection.save.leaveTitle}
        actions={
          <>
            <button type="button" data-autofocus onClick={() => stayHere()} className={SECONDARY_ACTION}>
              {it.collection.save.cancel}
            </button>
            <button
              type="button"
              onClick={() => {
                const to = leaving;
                if (to === null) return;
                // The changes are dropped: nothing asks again on the way out.
                leaveNow.current = true;
                drafts.current = [];
                session.current = null;
                setEditing(null);
                setUnsaved(0);
                setLeaving(null);
                if ("to" in to) router.push(to.to);
                else window.history.back();
              }}
              className={DANGER_ACTION}
            >
              {it.collection.save.leave}
            </button>
          </>
        }
      />
      <Dialog
        open={regenerating}
        onClose={() => setRegenerating(false)}
        title={it.collection.post.regenerateTitle}
        description={it.collection.post.regenerateDescription}
        actions={
          <>
            <button type="button" data-autofocus onClick={() => setRegenerating(false)} className={SECONDARY_ACTION}>
              {it.collection.post.cancel}
            </button>
            <button
              type="button"
              onClick={() => {
                // One dialog at a time: the save question, if any, takes this one's place.
                setRegenerating(false);
                void requestPost();
              }}
              className={DANGER_ACTION}
            >
              {it.collection.post.regenerateConfirm}
            </button>
          </>
        }
      />
      <Dialog
        open={resetting}
        onClose={() => setResetting(false)}
        title={it.collection.resetTexts.title}
        description={it.collection.resetTexts.description}
        actions={
          <>
            <button type="button" data-autofocus onClick={() => setResetting(false)} className={SECONDARY_ACTION}>
              {it.collection.resetTexts.cancel}
            </button>
            <button
              type="button"
              onClick={() => {
                setResetting(false);
                restoreAllTexts();
              }}
              className={DANGER_ACTION}
            >
              {it.collection.resetTexts.confirm}
            </button>
          </>
        }
      />
    </div>
  );
}

/** **Modifica tag**: at least one business line and one industry, saved with the collection's version. */
function TagsDialog({
  open,
  tags,
  options,
  onClose,
  onSave,
}: {
  open: boolean;
  tags: TagsValue;
  options: TagOptions;
  onClose: () => void;
  /** Resolves to null when saved, the refused fields, or a failure to show. */
  onSave: (tags: TagsValue) => Promise<null | CollectionField[] | string>;
}) {
  const copy = it.collection.tags;
  const [value, setValue] = useState(tags);
  const [errors, setErrors] = useState<CollectionField[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const close = () => {
    if (!pending) onClose();
  };
  const save = async () => {
    if (pending) return;
    const wrong = invalidFields(value);
    setErrors(wrong);
    setFailure(null);
    if (wrong.length > 0) return;
    setPending(true);
    const result = await onSave(value);
    setPending(false);
    if (result === null) onClose();
    else if (typeof result === "string") setFailure(result);
    else setErrors(result);
  };
  return (
    <Dialog
      open={open}
      onClose={close}
      wide
      title={copy.title}
      actions={
        <>
          <button type="button" onClick={close} className={SECONDARY_ACTION}>
            {copy.cancel}
          </button>
          <button type="button" aria-disabled={pending || undefined} onClick={() => void save()} className={cn(PRIMARY_ACTION, "aria-disabled:opacity-60")}>
            {copy.save}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <TagsFields value={value} onChange={setValue} options={options} errors={errors} disabled={pending} />
        <p role="alert" className="font-body text-sm text-danger empty:hidden">
          {failure ?? ""}
        </p>
      </div>
    </Dialog>
  );
}

/**
 * Video and Carosello while the collection's post isn't ready: "Stiamo scrivendo il post della
 * raccolta…" (the page reads it again until it is), the failure with **Riprova**, or a collection
 * made before posts with **Scrivi il post**.
 */
function PostState({ status, pending, onRequest }: { status: Exclude<ViewPost["status"], "ready">; pending: boolean; onRequest: () => void }) {
  const copy = it.collection.post;
  return (
    <div data-post-state={status} className="grid min-h-0 flex-1 place-items-center p-8">
      <div className="flex max-w-sm flex-col items-center gap-4 text-center">
        {status === "generating" ? (
          <p role="status" className="font-body text-base text-foreground">
            {copy.generating}
          </p>
        ) : (
          <>
            <p role={status === "failed" ? "alert" : undefined} className="font-body text-base text-foreground">
              {status === "failed" ? copy.failed : copy.missing}
            </p>
            <button type="button" aria-disabled={pending || undefined} aria-busy={pending || undefined} onClick={onRequest} className={cn(PRIMARY_ACTION, "aria-disabled:opacity-60")}>
              {status === "failed" ? copy.retry : copy.write}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
