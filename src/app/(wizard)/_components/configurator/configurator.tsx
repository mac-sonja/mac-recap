"use client";

import { BadgeCheck, PanelLeft, PanelRight, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { DANGER_ACTION, PRIMARY_ACTION, SECONDARY_ACTION } from "@/app/_components/button-styles";
import type { ActionResult } from "@/app/_lib/action-result";
import { CaseShareButton } from "@/app/(tool)/case-studies/_components/case-share-button";
import type { ThemeChoice } from "@/app/_lib/theme";
import {
  CURRENT_SCHEMA_VERSION,
  type AnimationElement,
  type Background,
  type Block,
  type Crop,
  type DocumentKind,
  type MediaFit,
  type MockupSetup,
  type Page,
  type TextGroupAlign,
} from "@/modules/generation";
import type { ListedAsset } from "@/modules/material";
import { defaultPages, FORMAT_IDS, hasBrandPages, isBrandPageKey, type BoundValues, type FormatId, type Layout, type RenderAsset } from "@/modules/rendering";
import { fill, it } from "@/shared/i18n/it";
import { cn } from "@/shared/utils";
import { Dialog } from "@/app/_components/dialog";
import { AnimationDialog } from "./animation-dialog";
import { MockupDialog } from "./mockup/mockup-dialog";
import { uploadMockup } from "./mockup/upload-mockup";
import { BoundFieldPanel } from "./bound-field-panel";
import {
  boundEditorOf,
  isTypedEditor,
  planFieldSave,
  recordOf,
  refusalMessage,
  runFieldSave,
  saveErrorMessage,
  shownValues,
  typedChange,
  typedValueOf,
  type AnyEditableFields,
  type FieldActions,
  type FieldChange,
  type FieldOptions,
  type TypedEditor,
} from "./bound-fields";
import { OverflowReport, type FormatPages, type OverflowByFormat } from "./overflow-report";
import { Canvas, type CanvasGroup } from "./canvas";
import { CLOSING_SEGMENT, fileKeyAfterEdit, INTRO_SEGMENT, isIntroPage, ownPageKey, splitFilePageKey, type ClientFile, type FilePartData } from "./client-file";
import type { CanvasDrag } from "./canvas-drag";
import { applyDefaultPage, restorableAs, type GeneratedTexts } from "./default-pages";
import type { InstagramView } from "./instagram-overlay";
import { setTracks, type Axis } from "./grid-resize";
import { LeftPanel, type ElementKey } from "./left-panel";
import {
  addBlock,
  addElement,
  addPage,
  applyLayout,
  clearAssets,
  deletePage,
  forgetAssets,
  insertAnimation,
  insertMedia,
  withMockup,
  insertNewElement,
  MAX_ELEMENTS_PER_BLOCK,
  MAX_PAGES_PER_FORMAT,
  moveBlockToPage,
  moveElement,
  movePage,
  pasteBlock,
  placeMedia,
  removeSelection,
  setBackground,
  shuffleLayout,
  swapBlocks,
  withAnimation,
  withCrop,
  withFit,
  type AnimationChoice,
  type DropTarget,
  type MediaTarget,
  type PageEdit,
} from "./page-editing";
import { isMedia, pageAssetIds, type MediaUploadRules } from "./media-files";
import { RightPanel, type FilePagine, type RightTab } from "./right-panel";
import { MediaPickerDialog } from "./media-picker-dialog";
import { findElement, resolveSelection, stepOut, type Selection } from "./selection";
import { StatusMessage, useStatusMessage } from "./status-message";
import { ICON_BUTTON, SOON_ID } from "./styles";
import { isOwnText, textElementAt, withGroupAlign, withText, withTextSettings, type TextSettings } from "./text-editing";
import { TopBar, type ConfiguratorHeader } from "./top-bar";
import {
  subjectKey,
  useDocument,
  type EditedRevision,
  type ForkInput,
  type ForkResult,
  type Formats,
  type SaveInput,
  type Subject,
  type SubjectKey,
} from "./use-document";
import { useClientFile } from "./use-client-file";

export type { ClientFile, FilePartData, FilePartRef } from "./client-file";
export type { AnyEditableFields, ClientEditableFields, EditableFields, FieldActions, FieldOptions } from "./bound-fields";
export type { Subject } from "./use-document";

export interface ConfiguratorProps {
  /** The top bar's document: name, code and status (a case today; a client's intro or file later). */
  header: ConfiguratorHeader;
  /**
   * Owner 2026-12-04: the case's name renamed from the top bar (a case only, with `fill
   * details`), saved at once: never part of the document or its undo history. Absent, the
   * name is plain text.
   */
  onRename?: (input: { caseId: string; name: string }) => Promise<ActionResult<{ name: string }>>;
  /** **Elimina** for a Da approvare case (owner 2026-11-30), at the foot of the left panel; none elsewhere. */
  deleteAction?: ReactNode;
  /** Owner 2026-12-11: **Scarta e elimina** for a Bozza, left of Approva in the top bar (a case only). */
  discardAction?: ReactNode;
  /** Owner 2026-12-10: the Approvato badge as a menu back to Bozza, in place of the plain badge (a case only). */
  statusAction?: ReactNode;
  /**
   * **Esporta** for an Approvato case (owner 2026-11-30), at the right of the top bar while no copy
   * is pending; a copy shows **Scarta le modifiche** and **Salva le modifiche** in its place.
   * `caseId` null without the `export` permission (the dialog shows, its Esporta stays inactive).
   * Owner 2026-12-15: it is **Condividi**, a menu of **Scarica** (that dialog) and **Copia link**;
   * `shareCaseId` null without the `create link` permission (no Copia link).
   */
  exportCase?: { caseId: string | null; shareCaseId: string | null; name: string };
  back: { href: string; label: string };
  /** The document's template ref (`mac-case@1`). */
  template: string;
  /** Each registry format's own pages, in order. */
  formats: Readonly<Record<FormatId, readonly Page[]>>;
  /** By asset id; an asset left out (rendition not ready) draws an empty cell. */
  assets: Readonly<Record<string, RenderAsset>>;
  values: BoundValues;
  /** The case's generated texts per format, by template key: what Pagine di default fills a page with (Story 4.4c). */
  generatedTexts: GeneratedTexts;
  /** The case's images a default page may place, oldest first (those the revision already uses). */
  images: readonly string[];
  /** No revision yet: the starter pages, with the *Bozza di prova* note. */
  trial: boolean;
  theme: ThemeChoice;
  /**
   * Whose head revision is edited (Story 4.3a): a case, or (Story 4.11a, client mode) a
   * client's intro and outro, `id` the intro's own id. Client mode groups the pages by role
   * (Introduzione, Chiusura), lists the client's files as the Media tab's own (uploads go to
   * the client) and the client's cases' under "Dalle sue case", edits only the client's
   * fields, and after Approva goes back to `back`. An Approvato intro is edited on a copy as
   * an approved case is (Story 4.11b): `onFork`, `onUpdateApproved` and `onDiscard` take its
   * `clientIntroId`.
   */
  subject: Subject;
  /** The head revision and its document kind; null with no revision (the trial pages). */
  revision: (EditedRevision & { kind: DocumentKind }) | null;
  /** The autosave's server action. */
  onSave: (input: SaveInput) => Promise<ActionResult<{ version: number }>>;
  /** The case's images and videos, oldest first: the Media tab's files (Story 4.5a). Client mode: the client's, in position order. */
  media: readonly ListedAsset[];
  /** What the Media tab's drop zone uploads (Story 2.7's rules, images and videos only). */
  mediaRules: MediaUploadRules;
  /**
   * The client's images and videos, in position order (Story 4.5c-2): the Media tab's
   * "Del cliente" group, usable wherever a case file is (placed on a page, Sostituisci,
   * Sfondo · Immagine, the Animazione dialog). Never starred, removed or uploaded here.
   */
  clientMedia?: readonly ListedAsset[];
  /**
   * The Media tab's bin on the tab's own files (owner 2026-12-04): given only for a role that may
   * remove them (`upload` for a case's files, `manage clients` for a client's). A file removed
   * leaves every page of every format. `minImages`: client mode, the client's minimum images,
   * asked about before an image removal goes below it.
   */
  mediaRemoval?: { minImages?: number };
  /** **Approva** (Story 4.8); undefined: it says it arrives soon. Client mode (Story 4.11a): keyed by `clientIntroId`, back to `back` after. */
  onApprove?: (input: SubjectKey & {
    revisionId: string;
    expectedRevisionVersion: number;
    expectedHeadVersion: number;
    overflow: Record<string, boolean>;
  }) => Promise<ActionResult<{ waiting: boolean }>>;
  /** The case's `head_version` as read: approval's (and Story 4.9's fork's) compare-and-set; undefined: no approval. */
  headVersion?: number;
  /** Story 4.9: forks an Approvato case's (Story 4.11b: or intro's) approved revision before its first save (`revision.fork`). */
  onFork?: (input: ForkInput) => Promise<ActionResult<ForkResult>>;
  /** Story 4.9: **Salva le modifiche** (was *Aggiorna la versione approvata*), with Approva's input, on the copy (Story 4.11b: an intro's too, by `clientIntroId`). */
  onUpdateApproved?: (input: SubjectKey & {
    revisionId: string;
    expectedRevisionVersion: number;
    expectedHeadVersion: number;
    overflow: Record<string, boolean>;
  }) => Promise<ActionResult<void>>;
  /** Story 4.9: **Scarta le modifiche**, the copy dropped (Story 4.11b: an intro's too, by `clientIntroId`). */
  onDiscard?: (input: SubjectKey & { revisionId: string; expectedHeadVersion: number }) => Promise<ActionResult<void>>;
  /** The client's files (ids and names): a page may show them, so they count as present (Story 4.8). Client mode: the client's cases' files. */
  clientFiles?: readonly { id: string; name: string }[];
  /** The render assets of files listed after the page loaded (Story 4.5b): a new upload can be drawn once its rendition is ready. */
  onRenderAssets?: (input: SubjectKey & { assetIds: string[] }) => Promise<ActionResult<Record<string, RenderAsset>>>;
  /**
   * The client's and the case's stored fields (Story 4.3d), with what their editors need and
   * the saves. All three given (and the case editable): bound texts and the meta line,
   * services and logos can be changed; otherwise a bound text says it can't be edited yet.
   */
  fields?: AnyEditableFields;
  fieldOptions?: FieldOptions;
  fieldActions?: FieldActions;
  /**
   * Story 4.12a, the client's whole file (`subject.kind` `client_file`): Introduzione, then one
   * group per approved case, then Chiusura, every page edited in place and saved to its own
   * part's revision. `revision`, `formats` and `onSave` stand in only (the parts carry their
   * own); Approva, Aggiorna and Scarta act on the intro alone (`onApprove`, `onUpdateApproved`,
   * `onDiscard` with its `clientIntroId`).
   */
  file?: ClientFile;
}

/** A fresh id for a new block or element. */
const newId = () => crypto.randomUUID();

/** Whether the person asked for reduced motion (a jump instead of a smooth scroll). */
const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

/** A key press that belongs to a field being typed in, not to the canvas (a checkbox or radio is not typed in). */
const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.closest('input:not([type="checkbox"], [type="radio"]), textarea, select') !== null);

/** A stable empty list, so the default keeps its identity across renders. */
const NO_CLIENT_FILES: readonly { id: string; name: string }[] = [];
/** Story 4.9: refusals of Aggiorna or Scarta that mean the case moved on meanwhile: the page reads it again. */
const STALE_COPY_CODES = new Set(["STALE_REVISION", "STALE_HEAD", "CASE_NOT_APPROVABLE", "CASE_NOT_EDITABLE", "REVISION_NOT_WRITABLE", "NOT_FOUND"]);
/** A stable empty list of client media, likewise. */
const NO_CLIENT_MEDIA: readonly ListedAsset[] = [];

/**
 * The configurator frame (Story 4.2a, C40, mockup `configurator.html`): full screen,
 * no sidebar. Top bar; left panel (312 px), canvas and right panel (224 px). Each panel
 * hides from its own bar and comes back from the canvas edge, focus following the
 * button that appears. The format switch shows that format's own pages. Selection:
 * a click frames a block or selects an element (its block framed); Esc steps out from
 * element to block to page to nothing. Messages show at the top of the canvas for a
 * few seconds (`role="status"`). Below 1024 px only the larger-screen message shows.
 *
 * Anteprima (Story 4.2b, C37): the top bar's eye shows the same canvas without the
 * panels or the selection (kept for the return); Carosello and Video become one
 * slideshow (← →), and Video can show Instagram's Reel or Story over the page (C34).
 * Esc goes back to the editor. In the Video editor, **Animazione testi** stops the loop.
 *
 * Editing (Story 4.3a): a double-click on a text, or Enter with it selected, types in it
 * on the page; in Anteprima a click does. Only the format in view changes. The document
 * saves itself (`useDocument`), ⌘Z and ⇧⌘Z (or the top bar) undo and redo every edit,
 * and a block whose text no longer fits shows a marker. Texts bound to the client or
 * the case, and an approved case, are not edited yet: they say so. The left panel sets
 * a selected text's style, alignment, colour and columns, and a Testi group's alignment
 * in its block (Story 4.3b), each change one undo step. Elementi adds an element to the
 * selected block, or a block; ⌘C, ⌘X and ⌘V copy, cut and paste a block; Backspace,
 * Delete or **Rimuovi** removes the selection (Story 4.3c). **Pagine di default** lays the
 * tools' page out as a template page, filled with the generated texts (Story 4.4c).
 * The right panel's **Media** tab lists, stars and uploads the case's images and videos
 * (Story 4.5a), then the client's under "Del cliente", used like the case's (Story 4.5c-2). A tile dragged onto an image or video replaces its file, dropped elsewhere
 * in a block adds it there; a tile clicked fills the selected image or video, else joins
 * the selected block; the left panel's **Sostituisci dai Media** opens the tab (Story 4.5b).
 * Its **Adattamento** sets Riempi, Adatta or Ritaglia; with Ritaglia the image is dragged
 * in its block and zoomed with **Zoom**, each gesture one undo step (Story 4.5b-3).
 * A file uploaded meanwhile gets its render asset once its rendition is ready. A save
 * refused for a file no longer in the Media names it and offers to take it off the page.
 *
 * Client and case fields (Story 4.3d): a text bound to the client's name, a result row or
 * the testimonial is typed on the page like an own text (Enter or leaving it saves, Esc
 * cancels); the meta line, the services and the logos are set in the left panel (a
 * double-click on the meta line focuses its year). Each change saves through the client's or
 * the case's own update, shows at once on every page and format, then the page reloads the
 * bound values. They aren't document edits: no undo step, no new revision version. A refused
 * or failed save puts the old value back and says why.
 *
 * Drag-and-drop (Story 4.3e), in the editor of an editable case: an Elementi button dragged
 * into a block goes before the element under the pointer (Blocco onto a page goes at its
 * end); an element dragged moves there, out of its Testi group or row; "⠿ Sposta", or a
 * block's only element, swaps its block with the one it's dropped on, or moves it to the
 * end of another page. Each drop is one undo step; a refused one says why and changes nothing.
 *
 * An Approvato case (Story 4.9), or an Approvato client intro (Story 4.11b), is edited under a
 * banner: the first save forks a working copy of the approved revision (`onFork`) and every
 * edit stages there, while the live reads (the case page, the library, the exports, the
 * client's materials) keep the approved version. With a copy pending the top bar offers
 * **Scarta le modifiche** and **Salva le modifiche**, each after a dialog; Salva
 * follows Approva's rules (no overflow, no missing file, else it names what's left). Client
 * and case fields stay read-only there, for an intro too: they live on the records and can't
 * be staged.
 */
export function Configurator({
  header: loadedHeader,
  onRename,
  deleteAction,
  discardAction,
  statusAction,
  exportCase,
  back,
  template,
  formats: initial,
  assets: initialAssets,
  generatedTexts,
  images,
  trial,
  theme,
  subject,
  revision,
  onSave,
  media,
  mediaRules,
  clientMedia = NO_CLIENT_MEDIA,
  mediaRemoval,
  onRenderAssets,
  onApprove,
  headVersion,
  onFork,
  onUpdateApproved,
  onDiscard,
  clientFiles = NO_CLIENT_FILES,
  fields,
  fieldOptions,
  fieldActions,
  values: loadedValues,
  file,
}: ConfiguratorProps) {
  const router = useRouter();
  /** Story 4.11a: a client's intro and outro (or, Story 4.12a, its whole file), not a case. */
  const clientMode = subject.kind !== "case";
  /** Story 4.12a: the client's whole file, each part its own document. */
  const fileMode = file !== undefined;
  /** Which bindings the field edits offer: the client's own only, in client mode. */
  const fieldMode = clientMode ? "client" : "case";
  const [message, say] = useStatusMessage();
  /**
   * The name on show (owner 2026-12-04): a rename shows at once and goes back on a failed
   * save; a new name from the page (after the refresh) replaces it.
   */
  const [shownName, setShownName] = useState(loadedHeader.name);
  const [loadedName, setLoadedName] = useState(loadedHeader.name);
  /** The last name the server confirmed: a failed rename goes back to it. */
  const confirmedName = useRef(loadedHeader.name);
  /** Counts renames: only the latest one's answer may set or put back the name. */
  const renameSeq = useRef(0);
  if (loadedName !== loadedHeader.name) {
    setLoadedName(loadedHeader.name);
    setShownName(loadedHeader.name);
  }
  useEffect(() => {
    confirmedName.current = loadedHeader.name;
  }, [loadedHeader.name]);
  const header = useMemo(() => ({ ...loadedHeader, name: shownName }), [loadedHeader, shownName]);
  const renameTo = useCallback(
    async (name: string) => {
      if (onRename === undefined) return;
      const seq = ++renameSeq.current;
      setShownName(name);
      let saved: ActionResult<{ name: string }> | null;
      try {
        saved = await onRename({ caseId: subject.id, name });
      } catch {
        saved = null;
      }
      if (saved?.ok === true) confirmedName.current = saved.value.name;
      const latest = seq === renameSeq.current;
      if (saved?.ok === true) {
        if (latest) setShownName(saved.value.name);
        // Lists and Esporta's file name read it from the page.
        router.refresh();
        return;
      }
      if (latest) {
        setShownName(confirmedName.current);
        say(it.configurator.rename.failed);
      }
      // The case moved on or went (as the other saves): the page loads its state afresh.
      if (saved !== null && (saved.error.code === "STALE_STATUS" || saved.error.code === "NOT_FOUND")) router.refresh();
    },
    [onRename, router, say, subject.id],
  );
  const single = useDocument({
    subject,
    // The client's file saves through its parts' own documents: this one stays idle.
    revision: fileMode ? null : revision,
    base: { schemaVersion: CURRENT_SCHEMA_VERSION, kind: revision?.kind ?? "case_history", template },
    initial: initial as Formats,
    save: onSave,
    onStale: () => router.refresh(),
    fork: onFork,
    headVersion,
  });
  /** The render assets: the page's, then those of files uploaded since (Story 4.5b) and of parts read again (Story 4.12a). */
  const [assets, setAssets] = useState(initialAssets);
  /** Story 4.12a: a part of the client's file that can't be read again: the whole page loads afresh. */
  const reloadPage = useCallback(() => window.location.reload(), []);
  const addAssets = useCallback((more: Readonly<Record<string, RenderAsset>>) => setAssets((current) => ({ ...current, ...more })), []);
  const filed = useClientFile(file, { say, reloadPage, onAssets: addAssets });
  /** A case's name is renamed here (owner 2026-12-04): in the top bar and on the intro's title. The client modes keep theirs. */
  const canRename = onRename !== undefined && subject.kind === "case" && filed === null;
  const doc = filed?.doc ?? single;
  const formats = doc.formats;
  /**
   * The document Approva, Aggiorna and Scarta act on: the one edited, or in the client's file
   * the intro's own (Story 4.12a: their blockers are measured on it alone); null without an intro.
   */
  const own = filed === null ? single : filed.intro;
  const ownPart = filed?.introPart ?? null;
  const ownStatus = filed === null ? header.status : ownPart?.status;
  const ownHeadVersion = filed === null ? headVersion : ownPart?.headVersion;
  const ownRevision = filed === null ? revision : (ownPart?.revision ?? null);
  /** The intro's (or the edited document's) pages, as its own revision holds them. */
  const ownFormats = own?.formats ?? formats;
  /** Story 4.9: an Approvato case, edited on a copy that goes online only through Aggiorna. */
  const approvedCase = ownStatus === "approved";
  // An approved revision is edited only when its first save can fork.
  const ownEditable =
    ownRevision !== null && ownRevision.editable && !trial && (ownRevision.fork !== true || ((filed === null ? onFork : file?.onForkIntro) !== undefined && ownHeadVersion !== undefined));
  /** Story 4.12a: the file is edited wherever one of its parts is. */
  const editable = filed === null ? ownEditable : [...(ownPart === null ? [] : [ownPart]), ...filed.cases].some((p) => p.revision.editable);
  /** Story 4.9: an approved case's working copy exists (its first save forked, or it was pending when the page loaded). */
  const copyPending = approvedCase && ownEditable && own !== null && !own.forkPending;
  /** The text being typed in; a bound one (Story 4.3d) with its editor and stored words. */
  const [editing, setEditing] = useState<{ pageKey: string; elementId: string; bound?: string; editor?: TypedEditor } | null>(null);
  /**
   * Client and case fields can be changed here (Story 4.3d); never on an approved case (Story 4.9:
   * they can't be staged). Story 4.12a: the client's fields write to the client from any part of its file.
   */
  const fieldsOn = editable && (fileMode || !approvedCase) && fields !== undefined && fieldOptions !== undefined && fieldActions !== undefined;
  /**
   * A field change shown at once, while it saves and until the page reloads the bound values:
   * kept only while the loaded values and fields are those it was made on.
   */
  const [fieldShown, setFieldShown] = useState<FieldShown | null>(null);
  const shownLive = fieldShown !== null && fieldShown.base === loadedValues && fieldShown.baseFields === fields;
  const values = shownLive ? fieldShown.values : loadedValues;
  const fieldsNow = shownLive ? fieldShown.fields : fields;
  /** A part's bound values in the client's file (Story 4.12a), with the client's as shown (a field just changed); the document's otherwise. */
  const fileIntro = filed?.introPart ?? null;
  const fileCases = filed?.cases;
  const partValues = useMemo(
    () => new Map([...(fileIntro === null ? [] : [fileIntro]), ...(fileCases ?? [])].map((p) => [p.key, { ...p.values, client: values.client }] as const)),
    [fileCases, fileIntro, values],
  );
  const valuesOf = useCallback(
    (part: FilePartData | undefined): BoundValues => (part === undefined ? values : (partValues.get(part.key) ?? { ...part.values, client: values.client })),
    [partValues, values],
  );
  /** A double-click on a meta line: its year field takes the focus once. */
  const [focusYear, setFocusYear] = useState<{ elementId: string; n: number } | null>(null);
  /** One text editing session: its changes are one undo step. */
  const session = useRef(0);
  /** One crop drag, Zoom or Dimensione slide (Stories 4.5b-3, 4.5c): its changes are one undo step. */
  const mediaGesture = useRef(0);
  const [formatId, setFormatId] = useState<FormatId>(FORMAT_IDS[0]);
  const [selection, setSelection] = useState<Selection>(null);
  const [inView, setInView] = useState<string | null>(null);
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [preview, setPreview] = useState(false);
  const [slide, setSlide] = useState(0);
  const [instagram, setInstagram] = useState<InstagramView>("off");
  const [textAnim, setTextAnim] = useState(true);
  /** Reduced motion, read when Anteprima opens: the slideshow then switches without a transition. */
  const [still, setStill] = useState(false);
  const [rightTab, setRightTab] = useState<RightTab>("pages");
  /** The case's images and videos as last listed. */
  const [files, setFiles] = useState(media);
  /** Every file name listed this session, by lowercased id: a file deleted since is still named in the refused-save banner. */
  const [names, setNames] = useState<ReadonlyMap<string, string>>(() => new Map(media.map((f) => [f.id.toLowerCase(), f.originalFileName])));
  const clientNames = useMemo<ReadonlyMap<string, string>>(() => new Map(clientFiles.map((f) => [f.id.toLowerCase(), f.name])), [clientFiles]);
  /** Every file that can go on a page: the case's images and videos as last listed, then the client's (Story 4.5c-2). */
  const pickable = useMemo(() => [...files, ...clientMedia], [files, clientMedia]);
  /**
   * Story 4.12a: whether an edit of the client's file puts on a case's page a file it may not
   * show: another case's (a case holds only its own and the client's files). A file already
   * there before the edit doesn't count.
   */
  const addsOtherCaseFile = useCallback(
    (next: Formats): boolean => {
      if (filed === null) return false;
      const client = files.map((f) => f.id.toLowerCase());
      for (const id of FORMAT_IDS) {
        if (next[id] === formats[id]) continue;
        for (const part of filed.cases) {
          const allowed = new Set([...(part.ownAssetIds ?? []).map((a) => a.toLowerCase()), ...client]);
          const of = (pages: readonly Page[]) => pageAssetIds(pages.filter((p) => splitFilePageKey(p.pageKey)?.segment === part.key));
          const before = of(formats[id]);
          for (const asset of of(next[id])) if (!before.has(asset) && !allowed.has(asset)) return true;
        }
      }
      return false;
    },
    [filed, files, formats],
  );
  /**
   * Records an edit of the document (one undo step, or part of `group`'s). Story 4.12a: the
   * client's file refuses one that moves a page into another part, touches a part that can't be
   * edited, or puts another case's file on a case's page, and says so (false).
   */
  const commit = useCallback(
    (next: Formats, changedFormat: FormatId, group?: string): boolean => {
      if (addsOtherCaseFile(next)) {
        say(it.configurator.file.otherCase);
        return false;
      }
      // The client's file says itself why it refused (Story 4.12a).
      return doc.change(next, changedFormat, group) !== false;
    },
    [addsOtherCaseFile, doc, say],
  );
  /** Ids whose render asset is being read. */
  const reading = useRef(new Set<string>());
  /** The latest assets: the Media tab's polling may call an older `listed`. */
  const assetsNow = useRef(assets);
  useEffect(() => {
    assetsNow.current = assets;
  });
  const mediaTab = useRef<HTMLButtonElement>(null);
  /** **Sostituisci dai Media** pressed: focus the Media tab once it shows. */
  const focusMedia = useRef(false);

  const canvasRef = useRef<HTMLElement>(null);
  const hideLeft = useRef<HTMLButtonElement>(null);
  const hideRight = useRef<HTMLButtonElement>(null);
  const showLeft = useRef<HTMLButtonElement>(null);
  const showRight = useRef<HTMLButtonElement>(null);
  const previewButton = useRef<HTMLButtonElement>(null);
  /** On entering or leaving Anteprima: the page to bring back to the middle, and whether Esc moved focus. */
  const previewAnchor = useRef<{ pageKey: string | null; focus: boolean } | null>(null);
  /** The button to focus once the panel toggle has rendered. */
  const focusNext = useRef<RefObject<HTMLButtonElement | null> | null>(null);

  const pages = formats[formatId];
  const { page: selectedPage, block, element } = resolveSelection(pages, selection);
  // The page tools act on the selected page, else on the page in view, else on the first.
  const toolPage = selectedPage ?? pages.find((p) => p.pageKey === inView) ?? pages[0];

  /** Story 4.12a: the part of the client's file a page belongs to; undefined for a case or an intro. */
  const partOfPage = useCallback(
    (pageKey: string | undefined): FilePartData | undefined => (filed === null || pageKey === undefined ? undefined : filed.partOf(pageKey)),
    [filed],
  );
  /** A page's template: its part's in the client's file. */
  const templateOf = useCallback((pageKey: string | undefined) => partOfPage(pageKey)?.template ?? template, [partOfPage, template]);


  const slideshow = preview && formatId !== "presentazione_16_9";
  const soon = useCallback((tool: string) => say(fill(it.configurator.soonMessage, { tool })), [say]);

  function pickFormat(next: FormatId) {
    if (next === formatId) return;
    setEditing(null);
    setFormatId(next);
    setSelection(null);
    setInView(null);
    setSlide(0);
    canvasRef.current?.scrollTo?.({ top: 0 });
  }

  function togglePreview(on: boolean, focus = false) {
    // Keep the canvas on the same page: leaving a slideshow, the page it showed; otherwise
    // the selected page, else the page in view.
    const shown = slideshow ? pages[Math.max(0, Math.min(pages.length - 1, slide))]?.pageKey : undefined;
    previewAnchor.current = { pageKey: shown ?? selectedPage?.pageKey ?? inView, focus };
    if (on) {
      // The slideshow starts at the selected page, else at the first.
      setSlide(Math.max(0, selectedPage === undefined ? 0 : pages.indexOf(selectedPage)));
      setStill(reducedMotion());
    }
    setPreview(on);
  }

  /** The latest `togglePreview(false, true)`, for the key handler. */
  const leavePreview = useRef(() => {});
  useEffect(() => {
    leavePreview.current = () => togglePreview(false, true);
  });

  const step = useCallback(
    (delta: -1 | 1) => setSlide((current) => Math.max(0, Math.min(pages.length - 1, current + delta))),
    [pages.length],
  );

  useLayoutEffect(() => {
    const anchor = previewAnchor.current;
    previewAnchor.current = null;
    if (anchor === null) return;
    if (anchor.pageKey !== null) {
      canvasRef.current?.querySelector(`[data-canvas-page="${anchor.pageKey}"]`)?.scrollIntoView?.({ block: "center", behavior: "auto" });
    }
    // Esc unmounted the focused slideshow or Instagram button: focus goes to the eye.
    if (anchor.focus) previewButton.current?.focus();
  }, [preview]);

  function selectPage(pageKey: string) {
    setSelection({ pageKey });
    const node = canvasRef.current?.querySelector(`[data-canvas-page="${pageKey}"]`);
    node?.scrollIntoView?.({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" });
  }

  function toggleLeft(open: boolean) {
    focusNext.current = open ? hideLeft : showLeft;
    setLeftOpen(open);
  }

  function toggleRight(open: boolean) {
    focusNext.current = open ? hideRight : showRight;
    setRightOpen(open);
  }

  useEffect(() => {
    const target = focusNext.current;
    focusNext.current = null;
    target?.current?.focus();
  }, [leftOpen, rightOpen]);

  /** The Animazione dialog (Story 4.5c): a new animation for a block, or an existing one to change. */
  /** `before`: a dropped Animazione goes before that element (Story 4.3e); else at the block's end. */
  /**
   * The mockup generator (Beta, owner 2026-12-11), opened by Elementi's Mockup for a block as
   * Animazione is: its Inserisci puts the mockup there as an image (`before`: where it was dropped).
   */
  const [mockupTarget, setMockupTarget] = useState<{ pageKey: string; blockId: string; before?: string; elementId?: string } | null>(null);
  /** Bumped once a mockup is in the Media: the Media tab reads its files again. */
  const [mediaRefresh, setMediaRefresh] = useState(0);
  const [animationDialog, setAnimationDialog] = useState<{ pageKey: string; blockId: string; elementId?: string; before?: string } | null>(null);

  /** Cambia immagine / Cambia video (owner 2026-12-14): the image or video double-clicked, and its kind. */
  const [mediaPicker, setMediaPicker] = useState<{ target: NonNullable<Selection>; kind: "image" | "video" } | null>(null);

  /** A double-click (or Enter) on an element: a text with its own words opens for typing; any other text says it can't yet; an animation opens its dialog; a mockup its generator; another image or video Sostituisci dai Media. */
  const requestEdit = useCallback(
    (pageKey: string, elementId: string) => {
      // MAC's own pages are never edited here: a collection is the only place their title changes.
      if (isBrandPageKey(pageKey)) return;
      const at = selectionOf(formats[formatId], pageKey, elementId);
      const { element: target } = resolveSelection(formats[formatId], at);
      if (target?.type === "animation" && at?.blockId !== undefined) {
        if (!editable) {
          say(fill(it.configurator.soonMessage, { tool: it.configurator.tools.animation.change }));
          return;
        }
        setSelection(at);
        setAnimationDialog({ pageKey, blockId: at.blockId, elementId });
        return;
      }
      // Owner 2026-12-11: a mockup reopens its generator, as it was left; any other image or video opens Sostituisci dai Media.
      if ((target?.type === "image" || target?.type === "video") && at?.blockId !== undefined) {
        if (!editable) return;
        setSelection(at);
        if (target.type === "image" && target.mockup !== undefined) setMockupTarget({ pageKey, blockId: at.blockId, elementId });
        // Owner 2026-12-14: Cambia immagine / Cambia video, to upload a file or pick one from the Media.
        else setMediaPicker({ target: at, kind: target.type });
        return;
      }
      const text = textElementAt(formats[formatId], pageKey, elementId);
      if (text === undefined) return;
      const select = () =>
        setSelection((current) => (current?.pageKey === pageKey && current.elementId === elementId ? current : selectionOf(formats[formatId], pageKey, elementId)));
      if (editable && isOwnText(text)) {
        session.current += 1;
        select();
        setEditing({ pageKey, elementId });
        return;
      }
      // A client or case field (Story 4.3d); anything else can't be edited here.
      const editor = fieldsOn && fieldsNow !== undefined ? boundEditorOf(text, fieldMode) : null;
      if (editor === null || fieldsNow === undefined) {
        say(it.configurator.editSoon);
        return;
      }
      if (editor.kind === "meta") {
        select();
        setLeftOpen(true);
        setFocusYear((current) => ({ elementId, n: (current?.n ?? 0) + 1 }));
        return;
      }
      if (!isTypedEditor(editor)) return;
      if (editor.kind === "name" && fieldsNow.client.logoId === null) {
        say(it.configurator.fields.needLogo);
        return;
      }
      // The rename saves through `updateClient`, which needs the sector and description: refused before any typing.
      if (editor.kind === "name" && (fieldsNow.client.industry === null || fieldsNow.client.description.trim() === "")) {
        say(it.configurator.fields.needClientInfo);
        return;
      }
      if ((editor.kind === "resultLabel" || editor.kind === "resultValue") && recordOf(fieldsNow).results[editor.index] === undefined) {
        say(clientMode ? it.configurator.clientMode.noRow : it.configurator.fields.noRow);
        return;
      }
      session.current += 1;
      select();
      setEditing({ pageKey, elementId, bound: typedValueOf(editor, fieldsNow), editor });
    },
    [clientMode, editable, fieldMode, fieldsNow, fieldsOn, formatId, formats, say],
  );

  /** The latest shown fields and values, for a save queued behind another. */
  const fieldState = useRef({ loadedValues, fields, values, fieldsNow, fieldShown: shownLive ? fieldShown : null });
  useEffect(() => {
    fieldState.current = { loadedValues, fields, values, fieldsNow, fieldShown: shownLive ? fieldShown : null };
  });
  /** Field saves run one at a time, each on the fields the previous one left. */
  const fieldQueue = useRef<Promise<unknown>>(Promise.resolve());

  /**
   * Saves one field change (Story 4.3d): the whole input from the stored fields plus the
   * change, through the client's or the case's own action. It shows at once; once saved the
   * page reloads the bound values. Refused or failed: the old value back, and the message.
   * Resolves whether it saved (an unchanged value counts as saved).
   */
  const commitField = useCallback(
    (change: FieldChange): Promise<boolean> => {
      const run = async (): Promise<boolean> => {
        const now = fieldState.current;
        if (!fieldsOn || fieldActions === undefined || fieldOptions === undefined || now.fieldsNow === undefined) return false;
        const plan = planFieldSave(now.fieldsNow, change, subject.id, fieldOptions);
        if (!plan.ok) {
          if (plan.reason === "unchanged") return true;
          say(refusalMessage(plan, fieldMode));
          return false;
        }
        const before = now.fieldShown;
        const shown: FieldShown = {
          base: now.loadedValues,
          baseFields: now.fields,
          values: shownValues(now.values, plan.next, change, { sectors: fieldOptions.sectors, serviceLabel: (line) => it.businessLines[line] }),
          fields: plan.next,
        };
        setFieldShown(shown);
        fieldState.current = { ...now, values: shown.values, fieldsNow: shown.fields, fieldShown: shown };
        let result: ActionResult<unknown> | undefined;
        try {
          result = await runFieldSave(fieldActions, plan.save);
        } catch {
          result = undefined;
        }
        if (result?.ok) {
          router.refresh();
          return true;
        }
        setFieldShown(before);
        const after = fieldState.current;
        fieldState.current = {
          ...after,
          values: before?.values ?? after.loadedValues,
          fieldsNow: before?.fields ?? after.fields,
          fieldShown: before,
        };
        const code = result === undefined ? undefined : result.error.code;
        say(saveErrorMessage(code, fieldMode));
        // The case moved on (approved, deleted): the page shows where it is now.
        if (code === "STALE_STATUS" || code === "NOT_FOUND") router.refresh();
        return false;
      };
      const next = fieldQueue.current.then(run, run);
      fieldQueue.current = next;
      return next;
    },
    [fieldActions, fieldMode, fieldOptions, fieldsOn, router, say, subject.id],
  );

  /**
   * Anteprima (owner, 2026-11-04): a client or case field (name, result rows, testimonial,
   * meta line) is changed only in the editor, and a click on it says so. Own texts type as before.
   */
  const previewPick = useCallback(
    (pageKey: string, elementId: string) => {
      if (!fieldsOn) return;
      const editor = boundEditorOf(textElementAt(formats[formatId], pageKey, elementId), fieldMode);
      if (isTypedEditor(editor) || editor?.kind === "meta") say(it.configurator.fields.fromEditor);
    },
    [fieldMode, fieldsOn, formatId, formats, say],
  );

  /** A bound text's typing ended: what was typed saves, Esc (null) leaves it as it was. */
  const fieldCommit = useCallback(
    (_pageKey: string, _elementId: string, text: string | null) => {
      const editor = editing?.editor;
      session.current += 1;
      setEditing(null);
      if (text === null || editor === undefined) return;
      void commitField(typedChange(editor, text));
    },
    [commitField, editing],
  );

  const textInput = useCallback(
    (pageKey: string, elementId: string, text: string) => {
      const pages = formats[formatId];
      const next = withText(pages, pageKey, elementId, text);
      if (next === pages) return;
      commit({ ...formats, [formatId]: next }, formatId, `text-${session.current}-${pageKey}-${elementId}`);
    },
    [commit, formatId, formats],
  );

  const textDone = useCallback(() => {
    session.current += 1;
    setEditing(null);
    doc.flush();
  }, [doc]);

  /** A text panel or Testi group control on the selected element: one undo step, in the format in view. */
  const applyToSelection = useCallback(
    (edit: (pages: readonly Page[], pageKey: string, elementId: string) => readonly Page[]) => {
      if (!editable || selection?.elementId === undefined) return;
      const current = formats[formatId];
      const next = edit(current, selection.pageKey, selection.elementId);
      if (next !== current) commit({ ...formats, [formatId]: next }, formatId);
    },
    [commit, editable, formatId, formats, selection],
  );
  /** The block ⌘C or ⌘X took, for ⌘V (any page, any format). */
  const clipboard = useRef<Block | null>(null);

  /** An edit's selection as the canvas will show it (Story 4.12a: a page made in the client's file takes its segment's key). */
  const selectionAfter = useCallback(
    (next: readonly Page[], at: NonNullable<Selection>): NonNullable<Selection> =>
      filed === null ? at : { ...at, pageKey: fileKeyAfterEdit(next, at.pageKey, filed.segments[formatId]) },
    [filed, formatId],
  );

  /** A page edit in the format in view (one undo step), its result selected; a refusal says why. */
  const applyPageEdit = useCallback(
    (edit: PageEdit) => {
      if (!edit.ok) {
        if (edit.reason === "noBlock") say(it.configurator.edit.needBlock);
        else if (edit.reason === "pageFull") say(it.configurator.edit.pageFull);
        else if (edit.reason === "over") say(edit.over === 1 ? it.configurator.edit.layoutOverOne : fill(it.configurator.edit.layoutOver, { k: edit.over }));
        else if (edit.reason === "empty") say(it.configurator.edit.defaultEmpty);
        else if (edit.reason === "blockFull") say(it.configurator.edit.blockFull);
        else if (edit.reason === "offBlock") say(it.configurator.media.dropOffBlock);
        else if (edit.reason === "formatFull") say(fill(it.configurator.pages.formatFull, { n: MAX_PAGES_PER_FORMAT }));
        return false;
      }
      if (!commit({ ...formats, [formatId]: edit.pages }, formatId)) return false;
      setSelection(selectionAfter(edit.pages, edit.selection));
      return true;
    },
    [commit, formatId, formats, say, selectionAfter],
  );

  /** An Elementi button: Blocco after the selected block (else at the end of the tools' page), anything else into the selected block. */
  const addFromElementi = useCallback(
    (key: ElementKey) => {
      if (!editable) return;
      const current = formats[formatId];
      if (key === "animation" || key === "mockup") {
        // The animation (or the mockup) goes in once it is chosen in its dialog (mockup `addElement`).
        if (selection?.blockId === undefined || block === undefined) say(it.configurator.edit.needBlock);
        // A full block says so before any choice is made.
        else if (block.elements.length >= MAX_ELEMENTS_PER_BLOCK) say(it.configurator.edit.blockFull);
        else if (key === "mockup") setMockupTarget({ pageKey: selection.pageKey, blockId: selection.blockId });
        else setAnimationDialog({ pageKey: selection.pageKey, blockId: selection.blockId });
        return;
      }
      if (key !== "block") {
        applyPageEdit(addElement(current, selection, key, newId));
        return;
      }
      const pageKey = selection?.pageKey ?? toolPage?.pageKey;
      if (pageKey !== undefined) applyPageEdit(addBlock(current, pageKey, selection?.blockId, formatId, templateOf(pageKey), newId));
    },
    [applyPageEdit, block, editable, formatId, formats, say, selection, templateOf, toolPage],
  );

  /** The animation the dialog changes (its type and media), or null for a new one. */
  const animationInitial = (() => {
    if (animationDialog?.elementId === undefined) return null;
    const { element: el } = resolveSelection(formats[formatId], animationDialog as NonNullable<Selection>);
    return el?.type === "animation" ? { animation: el.animation, assetIds: el.assetIds, fit: el.fit, size: el.size } : null;
  })();

  /** The mockup the generator reopens (a double-click on it), as it was left; undefined for a new one. */
  const mockupInitial = (() => {
    if (mockupTarget?.elementId === undefined) return undefined;
    const { element: el } = resolveSelection(formats[formatId], { pageKey: mockupTarget.pageKey, blockId: mockupTarget.blockId, elementId: mockupTarget.elementId });
    return el?.type === "image" ? el.mockup : undefined;
  })();

  /** The dialog's Inserisci or Salva: a new animation at the end of the block, or the existing one changed (one undo step). */
  const submitAnimation = useCallback(
    (choice: AnimationChoice) => {
      const target = animationDialog;
      setAnimationDialog(null);
      if (!editable || target === null) return;
      const current = formats[formatId];
      if (target.elementId === undefined) {
        applyPageEdit(insertAnimation(current, target.pageKey, target.blockId, choice, newId, target.before));
        return;
      }
      const next = withAnimation(current, target.pageKey, target.elementId, { animation: choice.animation, assetIds: choice.assetIds });
      if (next !== current) commit({ ...formats, [formatId]: next }, formatId);
    },
    [animationDialog, applyPageEdit, commit, editable, formatId, formats],
  );

  /** Puts an uploaded mockup on the page: read through a ref, so the edit sees the document as it is once the upload is done. */
  const placeMockup = useRef<(assetId: string, setup: MockupSetup) => boolean>(() => false);
  useEffect(() => {
    placeMockup.current = (assetId: string, setup: MockupSetup) => {
      const target = mockupTarget;
      if (!editable || target === null) return false;
      const current = formats[formatId];
      if (target.elementId === undefined) {
        return applyPageEdit(insertMedia(current, target.pageKey, target.blockId, { id: assetId, kind: "image" }, newId, target.before, setup));
      }
      // Reopened from the page: the new PNG and setup replace it, one undo step.
      const next = withMockup(current, target.pageKey, target.elementId, assetId, setup);
      if (next === current) return false;
      commit({ ...formats, [formatId]: next }, formatId);
      return true;
    };
  });

  const insertMockup = useCallback(
    async (png: File, setup: MockupSetup): Promise<boolean | "full"> => {
      if (!editable || mockupTarget === null) return false;
      const assetId = await uploadMockup(subject, png);
      if (assetId === null) return false;
      if (assetId === "full") return "full";
      setAssets((current) => (assetId in current ? current : { ...current, [assetId]: { url: URL.createObjectURL(png), kind: "image" } }));
      // In the Media either way: a refused placement (a block filled meanwhile) has said why.
      placeMockup.current(assetId, setup);
      setMockupTarget(null);
      setMediaRefresh((n) => n + 1);
      return true;
    },
    [editable, mockupTarget, subject],
  );

  /** A selected animation's Tipo, Adattamento or Dimensione; a Dimensione slide is one undo step. */
  const patchAnimation = useCallback(
    (patch: Partial<Pick<AnimationElement, "animation" | "fit" | "size">>, gesture = false) => {
      if (!editable || selection?.elementId === undefined) return;
      const current = formats[formatId];
      const next = withAnimation(current, selection.pageKey, selection.elementId, patch);
      if (next !== current) commit({ ...formats, [formatId]: next }, formatId, gesture ? `media-${mediaGesture.current}-${selection.elementId}` : undefined);
    },
    [commit, editable, formatId, formats, selection],
  );

  /** The canvas drag in progress (Story 4.3e): an element, a block or an Elementi button; null once it ends. */
  const [dragging, setDragging] = useState<CanvasDrag | null>(null);

  /** A drop's edit: off every block it says to drop the element inside one; any other refusal as usual. */
  const applyDrop = useCallback(
    (edit: PageEdit) => {
      if (!edit.ok && edit.reason === "offBlock") say(it.configurator.edit.dropOffBlock);
      else applyPageEdit(edit);
    },
    [applyPageEdit, say],
  );

  /**
   * A drag dropped on the canvas (Story 4.3e), in the format in view, one undo step: an
   * Elementi button adds its element before the one under the pointer (Blocco a block at
   * the page's end, Animazione opens its dialog for the block); an element moves there; a
   * block swaps with the block it's dropped on, or goes to the end of another page.
   */
  const canvasDrop = useCallback(
    (drag: CanvasDrag, target: DropTarget) => {
      setDragging(null);
      if (!editable) return;
      const current = formats[formatId];
      if (drag.kind === "new") {
        const key = drag.element;
        if (key === "block") applyPageEdit(addBlock(current, target.pageKey, undefined, formatId, templateOf(target.pageKey), newId));
        else if (key !== "animation" && key !== "mockup") applyDrop(insertNewElement(current, target, key, newId));
        else {
          const into = current.find((p) => p.pageKey === target.pageKey)?.blocks.find((b) => b.blockId === target.blockId);
          if (into === undefined) say(it.configurator.edit.dropOffBlock);
          else if (into.elements.length >= MAX_ELEMENTS_PER_BLOCK) say(it.configurator.edit.blockFull);
          else {
            setSelection({ pageKey: target.pageKey, blockId: into.blockId });
            const at = {
              pageKey: target.pageKey,
              blockId: into.blockId,
              ...(target.beforeElementId === undefined ? {} : { before: target.beforeElementId }),
            };
            if (key === "mockup") setMockupTarget(at);
            else setAnimationDialog(at);
          }
        }
        return;
      }
      // Never between formats: a drag started in another format's pages changes nothing.
      if (drag.formatId !== formatId) return;
      // Story 4.12a: never between the parts of the client's file (each is its own document).
      if (partOfPage(drag.pageKey)?.key !== partOfPage(target.pageKey)?.key) {
        say(it.configurator.file.otherPart);
        return;
      }
      if (drag.kind === "element") {
        const from = selectionOf(current, drag.pageKey, drag.elementId);
        if (from?.blockId !== undefined) applyDrop(moveElement(current, { pageKey: drag.pageKey, blockId: from.blockId, elementId: drag.elementId }, target));
        return;
      }
      const from = { pageKey: drag.pageKey, blockId: drag.blockId };
      applyPageEdit(
        target.blockId === undefined
          ? moveBlockToPage(current, from, target.pageKey, formatId, templateOf(target.pageKey))
          : swapBlocks(current, from, { pageKey: target.pageKey, blockId: target.blockId }),
      );
    },
    [applyDrop, applyPageEdit, editable, formatId, formats, partOfPage, say, templateOf],
  );

  /** A Layout thumbnail (Story 4.4a): the tools' page takes it, then is selected. */
  const pickLayout = useCallback(
    (layout: Layout) => {
      if (editable && toolPage !== undefined) applyPageEdit(applyLayout(formats[formatId], toolPage.pageKey, layout, newId));
    },
    [applyPageEdit, editable, formatId, formats, toolPage],
  );

  /** The template page page `pageKey` started as (owner, 2026-12-02); undefined for a page added by hand. */
  const restorableOf = useCallback(
    (pageKey: string) => restorableAs(defaultPages(formatId, templateOf(pageKey)), ownPageKey(pageKey)),
    [formatId, templateOf],
  );
  /** The result rows and testimonial a page's Risultati binds: its own part's (Story 4.12a), the client's in client mode (Story 4.11a). */
  const shapeOf = useCallback(
    (pageKey: string) => {
      const part = partOfPage(pageKey);
      const own = part === undefined ? (clientMode ? values.client : values.case) : part.subject.kind === "case" ? part.values.case : values.client;
      return { resultRows: own.results.length, hasTestimonial: own.testimonial !== null };
    },
    [clientMode, partOfPage, values],
  );
  /** Ripristina shows only where it would lay something out: a Risultati page with neither rows nor a testimonial builds nothing. */
  const restorable = useCallback(
    (pageKey: string) => {
      const defaultPage = restorableOf(pageKey);
      return defaultPage !== undefined && defaultPage.build({ newId, texts: {}, images: [], ...shapeOf(pageKey) }).length > 0;
    },
    [restorableOf, shapeOf],
  );

  /**
   * **Ripristina** on a page's label (owner, 2026-12-02; it was Pagine di default, Story 4.4c): the
   * page laid out again as the template page it started as, filled with the generated texts, then
   * selected. One undo step.
   */
  const restorePage = useCallback(
    (pageKey: string) => {
      if (!editable) return;
      const defaultPage = restorableOf(pageKey);
      if (defaultPage === undefined) return;
      // Story 4.12a: in the client's file, the texts and images of the page's own part; a case's page binds the case's rows.
      const part = partOfPage(pageKey);
      const done = applyPageEdit(
        applyDefaultPage(formats[formatId], pageKey, defaultPage, {
          texts: (part?.generatedTexts ?? generatedTexts)[formatId] ?? {},
          pool: part?.images ?? images,
          ...shapeOf(pageKey),
          newId,
        }),
      );
      if (done) say(it.configurator.pages.restored);
    },
    [applyPageEdit, editable, formatId, formats, generatedTexts, images, partOfPage, restorableOf, say, shapeOf],
  );

  /** **Mescola**: the tools' page on its next layout; the selection stays. */
  const shuffle = useCallback(() => {
    if (!editable || toolPage === undefined) return;
    const current = formats[formatId];
    const next = shuffleLayout(current, toolPage.pageKey, formatId, templateOf(toolPage.pageKey));
    if (next !== current) commit({ ...formats, [formatId]: next }, formatId);
  }, [commit, editable, formatId, formats, templateOf, toolPage]);

  /** Sfondo: the selected block's background, else the tools' page's. */
  const background = useCallback(
    (value: Background) => {
      if (!editable || toolPage === undefined) return;
      const current = formats[formatId];
      const next = setBackground(current, toolPage.pageKey, block?.blockId, value);
      if (next !== current) commit({ ...formats, [formatId]: next }, formatId);
    },
    [block, commit, editable, formatId, formats, toolPage],
  );

  /** A dragged border released (Story 4.4b): the page's new track sizes, one undo step; the selection stays. */
  const resize = useCallback(
    (pageKey: string, axis: Axis, sizes: number[]) => {
      if (!editable) return;
      const current = formats[formatId];
      const next = setTracks(current, pageKey, axis, sizes);
      if (next !== current) commit({ ...formats, [formatId]: next }, formatId);
    },
    [commit, editable, formatId, formats],
  );

  /** A Media file put at `target` (Story 4.5b): a drop goes before the element under it, a click at the end of the block. */
  const placeFile = useCallback(
    (target: MediaTarget, assetId: string, at: "before" | "end") => {
      if (!editable) return;
      const id = assetId.toLowerCase();
      const file = pickable.find((f) => f.id.toLowerCase() === id);
      if (file === undefined || !isMedia(file)) return;
      applyPageEdit(placeMedia(formats[formatId], target, { id: file.id, kind: file.kind as "image" | "video" }, at, newId));
    },
    [applyPageEdit, editable, pickable, formatId, formats],
  );

  /** A tile clicked: it fills the selected image or video, else joins the selected block. */
  const pickFile = useCallback(
    (file: ListedAsset) => {
      if (selection === null || block === undefined) {
        say(it.configurator.edit.needBlock);
        return;
      }
      placeFile(selection, file.id, "end");
    },
    [block, placeFile, say, selection],
  );

  /** Reads the render assets of `of` not drawn yet (nor being read); one still without a rendition is asked for again next time. */
  const readMissing = useCallback(
    (of: readonly ListedAsset[]) => {
      if (onRenderAssets === undefined) return;
      const missing = of.filter((f) => !(f.id in assetsNow.current) && !reading.current.has(f.id)).map((f) => f.id);
      if (missing.length === 0) return;
      for (const id of missing) reading.current.add(id);
      void onRenderAssets({ ...subjectKey(subject), assetIds: missing })
        .then((result) => {
          if (result.ok && Object.keys(result.value).length > 0) setAssets((current) => ({ ...current, ...result.value }));
        })
        .catch(() => undefined)
        .finally(() => {
          for (const id of missing) reading.current.delete(id);
        });
    },
    [onRenderAssets, subject],
  );

  /** The Media tab read the files again: keep them, and read the render assets of new ones, the client's included (Story 4.5c-2). */
  const listed = useCallback(
    (fresh: readonly ListedAsset[]) => {
      setFiles(fresh);
      setNames((current) => new Map([...current, ...fresh.map((f) => [f.id.toLowerCase(), f.originalFileName] as const)]));
      readMissing([...fresh, ...clientMedia]);
    },
    [clientMedia, readMissing],
  );

  /**
   * Where a file is on the pages, any format (the client's file: any part's pages, those it doesn't
   * show included): nowhere, on pages that can be edited here, or (`locked`) on a part's page that
   * can't be (read-only or not running), so it can't be taken off.
   */
  const usedOnPage = useCallback(
    (assetId: string): "none" | "page" | "locked" => {
      const id = assetId.toLowerCase();
      const on = (f: Formats) => pageAssetIds(Object.values(f)).has(id);
      if (filed === null) return on(formats) ? "page" : "none";
      let found: "none" | "page" = "none";
      for (const part of [...(filed.introPart === null ? [] : [filed.introPart]), ...filed.cases]) {
        const f = filed.partFormats(part.key);
        if (f === undefined || !on(f)) continue;
        if (!filed.canEdit(part.key)) return "locked";
        found = "page";
      }
      return found;
    },
    [filed, formats],
  );

  /**
   * A file the Media tab deleted (owner 2026-12-04): out of the files and the render assets, and
   * off every page of every format (its cells empty), the undo history included, so ⌘Z never
   * brings it back. Autosaved like an edit.
   */
  const mediaRemoved = useCallback(
    (file: ListedAsset) => {
      const id = file.id.toLowerCase();
      setFiles((current) => current.filter((f) => f.id.toLowerCase() !== id));
      setAssets((current) => {
        const keys = Object.keys(current).filter((key) => key.toLowerCase() === id);
        if (keys.length === 0) return current;
        const next = { ...current };
        for (const key of keys) delete next[key];
        return next;
      });
      doc.scrub((all) => forgetAssetsIn(all, [file.id]));
    },
    [doc],
  );
  const removal = useMemo(
    // Only while the document can be edited: a removal must be able to take the file off the pages.
    () => (mediaRemoval === undefined || !editable ? undefined : { ...mediaRemoval, usedOnPage, onRemoved: mediaRemoved }),
    [mediaRemoval, editable, usedOnPage, mediaRemoved],
  );

  // A client file whose rendition wasn't ready when the page loaded is asked for once on opening (Story 4.5c-2), then at every listing.
  useEffect(() => {
    readMissing(clientMedia);
  }, [clientMedia, readMissing]);

  /** **Sostituisci dai Media** / **Scegli dai Media**: the right panel shows, on its Media tab. */
  const openMedia = useCallback(() => {
    // Already showing: nothing re-renders, so focus it now.
    if (rightOpen && rightTab === "media") {
      mediaTab.current?.focus();
      return;
    }
    focusMedia.current = true;
    setRightOpen(true);
    setRightTab("media");
  }, [rightOpen, rightTab]);

  /** The latest placeFile: an upload in Cambia immagine places its file once done, with the document as it is then. */
  const placeLatest = useRef(placeFile);
  useEffect(() => {
    placeLatest.current = placeFile;
  });
  /** Lowercased ids on a page of the format in view: Cambia immagine marks them, as the Media tab does. */
  const onPageIds = useMemo(() => pageAssetIds(pages), [pages]);

  useEffect(() => {
    if (!focusMedia.current) return;
    focusMedia.current = false;
    mediaTab.current?.focus();
  }, [rightOpen, rightTab]);

  /** **Togli dalla pagina** on the refused-file banner: those files' images and videos emptied, in every format (one undo step). */
  const removeRefused = useCallback(() => {
    if (doc.refused === null) return;
    // Story 4.12a: in the client's file, only from the pages of the parts whose save was refused.
    const clear = (pages: readonly Page[]): readonly Page[] => {
      if (filed === null) return clearAssets(pages, doc.refused!);
      let changed = false;
      const next = pages.map((page) => {
        const segment = splitFilePageKey(page.pageKey)?.segment;
        // A case's segment is keyed by the case's part; Introduzione and Chiusura are the intro's.
        const partKey = segment === INTRO_SEGMENT || segment === CLOSING_SEGMENT ? ownPart?.key : segment;
        const refused = partKey === undefined ? null : filed.refusedOf(partKey);
        const out = refused === null ? page : (clearAssets([page], refused)[0] ?? page);
        if (out !== page) changed = true;
        return out;
      });
      return changed ? next : pages;
    };
    const next = Object.fromEntries(Object.entries(formats).map(([id, pages]) => [id, clear(pages)])) as Formats;
    const changed = (Object.keys(next) as FormatId[]).filter((id) => next[id] !== formats[id]);
    if (changed.length === 0) return;
    if (!commit(next, changed.includes(formatId) ? formatId : changed[0]!)) return;
    say(it.configurator.media.missing.removed);
  }, [commit, doc.refused, filed, formatId, formats, ownPart, say]);

  /** **Adattamento**: the selected image or video takes `fit` (one undo step). */
  const fitMedia = useCallback(
    (fit: MediaFit) => {
      if (!editable || selection?.elementId === undefined) return;
      const current = formats[formatId];
      const next = withFit(current, selection.pageKey, selection.elementId, fit);
      if (next !== current) commit({ ...formats, [formatId]: next }, formatId);
    },
    [commit, editable, formatId, formats, selection],
  );

  /** Ritaglia's drag or Zoom: element `elementId` of page `pageKey` shows `crop`; one gesture, one undo step. */
  const cropMedia = useCallback(
    (pageKey: string, elementId: string, crop: Crop) => {
      if (!editable) return;
      const current = formats[formatId];
      const next = withCrop(current, pageKey, elementId, crop);
      if (next !== current) commit({ ...formats, [formatId]: next }, formatId, `media-${mediaGesture.current}-${elementId}`);
    },
    [commit, editable, formatId, formats],
  );

  /** **Zoom** moved: the selected cropped element's zoom, its position kept (centred when none). */
  const zoomMedia = useCallback(
    (zoom: number) => {
      if (selection?.elementId === undefined || element === undefined || (element.type !== "image" && element.type !== "video")) return;
      const at = element.crop ?? { x: 0.5, y: 0.5, zoom: 1 };
      cropMedia(selection.pageKey, selection.elementId, { x: at.x, y: at.y, zoom });
    },
    [cropMedia, element, selection],
  );

  /** A crop drag or Zoom slide let go: the next one is a new undo step, and this one saves now. */
  const mediaDone = useCallback(() => {
    mediaGesture.current += 1;
    doc.flush();
  }, [doc]);

  /** A page added (Story 4.13): to scroll into view once it renders. */
  const scrollTo = useRef<string | null>(null);

  /** **+ Aggiungi pagina**: after the selected page, else at the end of Output; selected and scrolled into view. */
  const addNewPage = useCallback(() => {
    if (!editable) return;
    if (filed === null) {
      const edit = addPage(formats[formatId], selection?.pageKey, formatId, template, newId);
      if (applyPageEdit(edit) && edit.ok) scrollTo.current = edit.selection.pageKey;
      return;
    }
    // The client's file (Story 4.12a): in the selected page's part, after it, else at the end of the
    // last part; the page limit counts that part's own pages, not the whole file's.
    const segments = filed.segments[formatId];
    const all = formats[formatId];
    // With nothing selected: the last part with pages, else the first that can take one (the intro if ready, else the first case).
    const segment =
      segments.find((s) => s.pages.some((p) => p.pageKey === selection?.pageKey)) ??
      segments.findLast((s) => s.pages.length > 0) ??
      segments.find((s) => s.slot === "client_intro") ??
      segments.find((s) => s.slot === "case");
    if (segment === undefined) {
      say(it.configurator.file.noPartForPage);
      return;
    }
    if ((filed.partFormats(segment.partKey)?.[formatId].length ?? 0) >= MAX_PAGES_PER_FORMAT) {
      say(fill(it.configurator.pages.formatFull, { n: MAX_PAGES_PER_FORMAT }));
      return;
    }
    const after = segment.pages.some((p) => p.pageKey === selection?.pageKey) ? selection!.pageKey : segment.pages.at(-1)?.pageKey;
    const part = filed.partOf(after ?? "") ?? [...(ownPart === null ? [] : [ownPart]), ...filed.cases].find((p) => p.key === segment.partKey);
    const edit = addPage(segment.pages, after, formatId, part?.template ?? template, newId);
    if (!edit.ok) {
      applyPageEdit(edit);
      return;
    }
    // Where the segment starts in the file: after every page of the segments before it.
    const start = segments.slice(0, segments.indexOf(segment)).reduce((sum, s) => sum + s.pages.length, 0);
    const pages = [...all.slice(0, start), ...edit.pages, ...all.slice(start + segment.pages.length)];
    if (applyPageEdit({ ...edit, pages })) scrollTo.current = selectionAfter(pages, edit.selection).pageKey;
  }, [applyPageEdit, editable, filed, formatId, formats, ownPart, say, selection, selectionAfter, template]);

  useEffect(() => {
    const key = scrollTo.current;
    if (key === null) return;
    scrollTo.current = null;
    canvasRef.current?.querySelector(`[data-canvas-page="${key}"]`)?.scrollIntoView?.({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" });
  });

  /**
   * A page about to be deleted, asking first: a case's page in the client's file (Story 4.12a,
   * `part`), or any page from the Pagine bin (owner 2026-12-14; `side`).
   */
  const [confirmDelete, setConfirmDelete] = useState<{ pageKey: string; part: FilePartData | null; side: boolean } | null>(null);

  /**
   * The bin on a page's label, or **Elimina pagina**: that page out of the format in view (one
   * undo step). Story 4.12a: a case's page in the client's file asks first, since it goes from
   * the case too (`confirmed` once it did).
   */
  const removePage = useCallback(
    (pageKey: string, confirmed = false) => {
      // The intro stays (owner, 2026-12-02): it has no bin, and Elimina pagina is inactive on it.
      if (!editable || isIntroPage(pageKey)) return;
      const part = partOfPage(pageKey);
      if (!confirmed && part?.subject.kind === "case") {
        setConfirmDelete({ pageKey, part, side: false });
        return;
      }
      const current = formats[formatId];
      const next = deletePage(current, pageKey);
      if (next === current) return;
      if (!commit({ ...formats, [formatId]: next }, formatId)) return;
      if (selection?.pageKey === pageKey) setSelection(null);
      if (inView === pageKey) setInView(null);
      say(it.configurator.pages.deleted);
    },
    [commit, editable, formatId, formats, inView, partOfPage, say, selection],
  );

  /** The bin on a Pagine thumbnail (owner 2026-12-14): always asks first. */
  const askRemovePage = useCallback(
    (pageKey: string) => {
      if (!editable || isIntroPage(pageKey)) return;
      const part = partOfPage(pageKey);
      setConfirmDelete({ pageKey, part: part?.subject.kind === "case" ? part : null, side: true });
    },
    [editable, partOfPage],
  );

  /** A Pagine thumbnail dropped on another: the page moves there, keeping its section. */
  const reorderPage = useCallback(
    (from: string, to: string) => {
      if (!editable) return;
      const current = formats[formatId];
      const next = movePage(current, from, to);
      if (next !== current) commit({ ...formats, [formatId]: next }, formatId);
    },
    [commit, editable, formatId, formats],
  );

  const canApprove = ownEditable && own !== null && !approvedCase && onApprove !== undefined && ownHeadVersion !== undefined;
  /** Whose approval the top bar's buttons ask for: the edited subject, or in the client's file its intro (Story 4.12a). */
  const approvalSubject = ownPart?.subject ?? subject;
  /** The approval's subject moved on meanwhile: read it again (Story 4.12a: the intro alone, in the client's file). */
  const reloadOwn = useCallback(() => {
    if (filed !== null && ownPart !== null) void filed.reload(ownPart.key, true);
    else router.refresh();
  }, [filed, ownPart, router]);
  /** Story 4.9: Aggiorna and Scarta, only while the head differs from the approved revision. */
  const canUpdate = copyPending && onUpdateApproved !== undefined && onDiscard !== undefined;
  /** The overflow report measures behind typing, so a burst of edits isn't re-measured key by key. */
  const measuredFormats = useDeferredValue(ownFormats);
  /** Each format's first overflowing page, measured off screen (Story 4.8), with the pages it was measured on. */
  const [overflowFor, setOverflowFor] = useState<{ formats: FormatPages; report: OverflowByFormat } | null>(null);
  const onOverflowReport = useCallback((report: OverflowByFormat, measured: FormatPages) => setOverflowFor({ formats: measured, report }), []);
  // null until the pages in view are the ones measured.
  const overflowReport = overflowFor !== null && overflowFor.formats === ownFormats ? overflowFor.report : null;
  /** Files the server found missing at the last approval attempt (texts' sources included), for the document and file lists as they were then: any change lets the server check again. */
  const [serverMissingFor, setServerMissingFor] = useState<{ formats: Formats; files: unknown; clientFiles: unknown; ids: readonly string[] } | null>(null);
  const serverMissing =
    serverMissingFor !== null && serverMissingFor.formats === ownFormats && serverMissingFor.files === files && serverMissingFor.clientFiles === clientFiles
      ? serverMissingFor.ids
      : [];
  const [confirmApproval, setConfirmApproval] = useState(false);
  const [approving, setApproving] = useState(false);
  /** Story 4.9: which confirm dialog shows, and whether its call runs. */
  const [confirmCopy, setConfirmCopy] = useState<"discard" | null>(null);
  const [copyBusy, setCopyBusy] = useState(false);

  /** What still stops approval, in words: the first overflowing page, else the first missing file; null when clear. */
  const approvalBlocker = (() => {
    const a = it.configurator.approval;
    if (overflowReport === null || FORMAT_IDS.some((id) => overflowReport[id] === 0)) return a.measuring;
    const over = FORMAT_IDS.find((id) => overflowReport[id] !== null);
    if (over !== undefined) return fill(a.overflow, { format: it.configurator.formats[over], n: overflowReport[over]! });
    const present = new Set([...files, ...clientFiles].map((f) => f.id.toLowerCase()));
    const shown = pageAssetIds(Object.values(ownFormats));
    // The server's word wins: a file it found deleted may still be in the last listing.
    const missing = serverMissing[0]?.toLowerCase() ?? [...shown].find((id) => !present.has(id));
    if (missing === undefined) return null;
    return fill(a.missing, { name: names.get(missing) ?? clientNames.get(missing) ?? a.unknownFile });
  })();

  /** Confirmed in the dialog: saves what's pending, then approves this exact version. */
  const approve = useCallback(async () => {
    if (onApprove === undefined || ownHeadVersion === undefined || ownRevision === null || own === null || overflowReport === null) return;
    const a = it.configurator.approval;
    setApproving(true);
    let leaving = false;
    try {
      if (!(await own.settle())) {
        setConfirmApproval(false);
        say(a.notSaved);
        return;
      }
      const result = await onApprove({
        ...subjectKey(approvalSubject),
        revisionId: own.revisionId() ?? ownRevision.id,
        expectedRevisionVersion: own.version(),
        // A Bozza brought back from Approvato may have forked on its first edit (owner 2026-12-10): the fork's head version.
        expectedHeadVersion: own.headVersion() ?? ownHeadVersion,
        // 0 (not measured) counts as not cleared.
        overflow: Object.fromEntries(FORMAT_IDS.map((id) => [id, overflowReport[id] !== null])),
      });
      if (result.ok) {
        // Stays pending until the next page shows: no second approval meanwhile.
        leaving = true;
        setConfirmApproval(false);
        // Client mode (Story 4.11a): back to the client page, whose badge now reads Approvato.
        if (clientMode) router.push(back.href);
        else router.push(result.value.waiting ? "/case-studies?stato=in_review&approvata=1" : "/case-studies?approvata=1");
        return;
      }
      const code = result.error.code;
      const ids = result.error.assetIds ?? [];
      if (code === "MATERIAL_MISSING" && ids.length > 0) setServerMissingFor({ formats: ownFormats, files, clientFiles, ids });
      else if (code === "OVERFLOW_NOT_CLEARED") say(a.overflowServer);
      else if (
        code === "STALE_REVISION" ||
        code === "STALE_HEAD" ||
        code === "CASE_NOT_APPROVABLE" ||
        code === "REVISION_NOT_WRITABLE" ||
        code === "REVISION_WRITE_FAILED" ||
        code === "NOT_FOUND"
      ) {
        say(clientMode ? it.configurator.clientMode.stale : a.stale);
        reloadOwn();
      } else say(a.failed);
      setConfirmApproval(false);
    } catch {
      setConfirmApproval(false);
      say(a.failed);
    } finally {
      if (!leaving) setApproving(false);
    }
  }, [approvalSubject, back.href, clientFiles, clientMode, files, onApprove, overflowReport, own, ownFormats, ownHeadVersion, ownRevision, reloadOwn, router, say]);

  /**
   * **Salva le modifiche** (Story 4.9; no dialog since owner 2026-11-30): saves what's pending, then runs
   * Approva's checks on the copy, which becomes the approved version. The case stays here; the
   * next edit forks again.
   */
  const updateApproved = useCallback(async () => {
    const copyId = own?.revisionId();
    const head = own?.headVersion();
    const u = it.configurator.approvedEdit;
    if (onUpdateApproved === undefined || own === null || copyId === undefined || head === undefined || overflowReport === null) {
      setConfirmCopy(null);
      say(u.updateFailed);
      return;
    }
    setCopyBusy(true);
    try {
      if (!(await own.settle())) {
        setConfirmCopy(null);
        say(u.notSaved);
        return;
      }
      const result = await onUpdateApproved({
        ...subjectKey(approvalSubject),
        revisionId: own.revisionId() ?? copyId,
        expectedRevisionVersion: own.version(),
        expectedHeadVersion: own.headVersion() ?? head,
        // 0 (not measured) counts as not cleared.
        overflow: Object.fromEntries(FORMAT_IDS.map((id) => [id, overflowReport[id] !== null])),
      });
      setConfirmCopy(null);
      if (result.ok) {
        own.approved();
        say(u.updated);
        router.refresh();
        return;
      }
      const code = result.error.code;
      const ids = result.error.assetIds ?? [];
      if (code === "MATERIAL_MISSING" && ids.length > 0) setServerMissingFor({ formats: ownFormats, files, clientFiles, ids });
      else if (code === "OVERFLOW_NOT_CLEARED") say(it.configurator.approval.overflowServer);
      else if (STALE_COPY_CODES.has(code)) {
        say(clientMode ? it.configurator.clientMode.stale : it.configurator.approval.stale);
        reloadOwn();
      } else say(u.updateFailed);
    } catch {
      setConfirmCopy(null);
      say(u.updateFailed);
    } finally {
      setCopyBusy(false);
    }
  }, [approvalSubject, clientFiles, clientMode, files, onUpdateApproved, overflowReport, own, ownFormats, reloadOwn, router, say]);

  /** **Scarta le modifiche**, confirmed (Story 4.9): the copy is dropped and the configurator closes to `back` (owner, 2026-12-02). */
  const discardCopy = useCallback(async () => {
    const copyId = own?.revisionId();
    const head = own?.headVersion();
    const u = it.configurator.approvedEdit;
    if (onDiscard === undefined || own === null || copyId === undefined || head === undefined) {
      setConfirmCopy(null);
      say(u.discardFailed);
      return;
    }
    setCopyBusy(true);
    let leaving = false;
    try {
      // A save in flight lands first, so nothing reaches the copy after it is dropped.
      if (!(await own.settle())) {
        setConfirmCopy(null);
        say(u.discardFailed);
        return;
      }
      const result = await onDiscard({ ...subjectKey(approvalSubject), revisionId: own.revisionId() ?? copyId, expectedHeadVersion: own.headVersion() ?? head });
      setConfirmCopy(null);
      // Dropped: edits made before the page shows the approved version must not reach the copy.
      if (result.ok) own.stop();
      if (result.ok) {
        // Closed, as the back arrow does: the approved version stays as it was.
        leaving = true;
        router.push(back.href);
        return;
      }
      if (STALE_COPY_CODES.has(result.error.code)) {
        say(clientMode ? it.configurator.clientMode.stale : it.configurator.approval.stale);
        // The page reads the head again (Story 4.12a: a fresh intro, the rest of the file kept).
        reloadOwn();
        return;
      }
      say(u.discardFailed);
    } catch {
      setConfirmCopy(null);
      say(u.discardFailed);
    } finally {
      if (!leaving) setCopyBusy(false);
    }
  }, [approvalSubject, back.href, clientMode, onDiscard, own, reloadOwn, router, say]);

  /** Removes the selected element or block; false when there is nothing to remove. */
  const removeSelected = useCallback(() => {
    if (!editable) return false;
    const element = selection?.elementId !== undefined;
    if (!applyPageEdit(removeSelection(formats[formatId], selection, formatId, templateOf(selection?.pageKey)))) return false;
    say(element ? it.configurator.edit.elementRemoved : it.configurator.edit.blockRemoved);
    return true;
  }, [applyPageEdit, editable, formatId, formats, say, selection, templateOf]);

  /** ⌘C / ⌘X on a selected block; false when no block itself is selected. */
  const copyBlock = useCallback(
    (cut: boolean) => {
      if (!editable || selection?.blockId === undefined || selection.elementId !== undefined) return false;
      const { block: selected } = resolveSelection(formats[formatId], selection);
      if (selected === undefined) return false;
      clipboard.current = structuredClone(selected);
      if (!cut) say(it.configurator.edit.copied);
      else if (applyPageEdit(removeSelection(formats[formatId], selection, formatId, templateOf(selection.pageKey)))) say(it.configurator.edit.cut);
      return true;
    },
    [applyPageEdit, editable, formatId, formats, say, selection, templateOf],
  );

  /** ⌘V: the copied block after the selected one, else at the end of the selected page. */
  const paste = useCallback(() => {
    if (!editable || clipboard.current === null || selection === null) return false;
    applyPageEdit(pasteBlock(formats[formatId], selection, clipboard.current, formatId, templateOf(selection.pageKey), newId));
    return true;
  }, [applyPageEdit, editable, formatId, formats, selection, templateOf]);

  const textSettings = useCallback((settings: TextSettings) => applyToSelection((p, k, id) => withTextSettings(p, k, id, settings)), [applyToSelection]);
  const groupAlign = useCallback((align: TextGroupAlign) => applyToSelection((p, k, id) => withGroupAlign(p, k, id, align)), [applyToSelection]);

  const undo = useCallback(() => {
    const changed = doc.undo();
    if (changed !== undefined && changed !== formatId) pickFormat(changed);
  }, [doc, formatId]); // eslint-disable-line react-hooks/exhaustive-deps -- pickFormat reads only state set here

  const redo = useCallback(() => {
    const changed = doc.redo();
    if (changed !== undefined && changed !== formatId) pickFormat(changed);
  }, [doc, formatId]); // eslint-disable-line react-hooks/exhaustive-deps -- as undo

  /** The latest handlers, for the key listener. */
  const keys = useRef({ undo, redo, requestEdit, element, selection, removeSelected, copyBlock, paste });
  useEffect(() => {
    keys.current = { undo, redo, requestEdit, element, selection, removeSelected, copyBlock, paste };
  });

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      // Keys pressed in a dialog (the Animazione dialog) are the dialog's, never the page's below.
      if (event.defaultPrevented || typing(event.target) || (event.target instanceof Element && event.target.closest("dialog") !== null)) return;
      // ⌘Z / ⇧⌘Z (Ctrl elsewhere), in the editor and in Anteprima; inside a text the browser's own undo applies.
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) keys.current.redo();
        else keys.current.undo();
        return;
      }
      if (preview) {
        // In Anteprima Esc goes back to the editor, never a selection step; ← → step the slideshow.
        if (event.key === "Escape") leavePreview.current();
        else if (slideshow && (event.key === "ArrowRight" || event.key === "ArrowLeft")) {
          // ⌥/⌘/Ctrl + arrow belongs to the browser (back, forward, word jumps).
          if (event.altKey || event.metaKey || event.ctrlKey) return;
          event.preventDefault();
          step(event.key === "ArrowRight" ? 1 : -1);
        }
        return;
      }
      const mod = event.metaKey || event.ctrlKey;
      // Backspace or Delete removes the selected element or block; a held key removes only once
      // (the element's block is selected next, and must not go with it).
      if (!mod && (event.key === "Backspace" || event.key === "Delete")) {
        if (event.repeat) event.preventDefault();
        else if (keys.current.removeSelected()) event.preventDefault();
        return;
      }
      // ⌘C, ⌘X and ⌘V copy, cut and paste a block; with no block, or text highlighted, they stay the browser's.
      const key = event.key.toLowerCase();
      if (mod && !event.altKey && !event.shiftKey && (key === "c" || key === "x" || key === "v")) {
        const highlighted = document.getSelection?.()?.isCollapsed === false;
        if (key === "v" ? keys.current.paste() : !highlighted && keys.current.copyBlock(key === "x")) event.preventDefault();
        return;
      }
      if (event.key === "Escape") setSelection((current) => stepOut(current));
      // Enter on a selected text types in it.
      const { element: selected, selection: at } = keys.current;
      const onControl = event.target instanceof Element && event.target.closest("button, a, [role='button']") !== null;
      if (event.key === "Enter" && !onControl && selected?.type === "text" && at?.elementId !== undefined) {
        event.preventDefault();
        keys.current.requestEdit(at.pageKey, at.elementId);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [preview, slideshow, step]);

  /** Dati del cliente / Dati della case for a selected meta line, services or logos (Story 4.3d). */
  const panelEditor = fieldsOn ? boundEditorOf(element, fieldMode) : null;
  const fieldsPanel =
    panelEditor !== null && !isTypedEditor(panelEditor) && fieldsNow !== undefined && fieldOptions !== undefined && fieldActions !== undefined && selection?.elementId !== undefined ? (
      <BoundFieldPanel
        key={selection.elementId}
        editor={panelEditor}
        fields={fieldsNow}
        options={fieldOptions}
        logoUrl={values.client.logoUrl}
        onChange={commitField}
        onAddSector={fieldActions.addClientSector}
        onLogoFailed={say}
        focusYear={focusYear?.elementId === selection.elementId ? focusYear.n : 0}
        onYearFocused={() => setFocusYear(null)}
      />
    ) : undefined;

  /**
   * Story 4.12a, the client's file in the format in view: Introduzione, one group per case
   * ("{code} · {name}", with its unpublished copy's note and link), then Chiusura; each drawn
   * with its own part's template and values.
   */
  const fileGroups: CanvasGroup[] | undefined = (() => {
    if (filed === null) return undefined;
    const t = it.configurator.file;
    const segments = filed.segments[formatId];
    const introValues = valuesOf(ownPart ?? undefined);
    const introGroup = (key: string, label: string): CanvasGroup => ({
      key,
      label,
      template: ownPart?.template ?? template,
      values: introValues,
      pages: segments.find((s) => s.key === key)?.pages ?? [],
      ...(ownPart === null ? { empty: t.introNotReady } : {}),
    });
    return [
      introGroup(INTRO_SEGMENT, it.configurator.clientSections.intro),
      ...filed.cases.map((part) => ({
        key: part.key,
        label: fill(t.caseLabel, { code: part.code, name: part.name }),
        template: part.template,
        values: valuesOf(part),
        pages: segments.find((s) => s.key === part.key)?.pages ?? [],
        ...(filed.copyPending(part.key)
          ? {
              note: (
                <>
                  <span>{t.unpublished}</span>
                  {part.href !== undefined && (
                    <Link href={part.href} className="font-medium text-foreground underline underline-offset-2 hover:text-foreground-strong">
                      {t.openCase}
                    </Link>
                  )}
                </>
              ),
            }
          : {}),
      })),
      introGroup(CLOSING_SEGMENT, it.configurator.clientSections.outro),
    ];
  })();
  /** Pagine of the client's file: Introduzione and Chiusura thumbnails, a row per case between them. */
  const filePagine: FilePagine | undefined = (() => {
    if (fileGroups === undefined) return undefined;
    // As the canvas numbers them: in Presentazione MAC's intro is page 1.
    let start = hasBrandPages(formatId) && fileGroups.some((g) => g.pages.length > 0) ? 2 : 1;
    const numbered = fileGroups.map((group) => {
      const at = start;
      start += group.pages.length;
      return { group, start: at };
    });
    const intro = numbered[0]!;
    const closing = numbered.at(-1)!;
    return {
      intro: { ...intro.group, start: intro.start },
      closing: { ...closing.group, start: closing.start },
      projects: numbered.slice(1, -1).map(({ group, start: at }) => {
        const part = filed!.cases.find((c) => c.key === group.key)!;
        return { key: group.key, name: part.name, code: part.code, template: group.template, values: group.values, first: group.pages[0], start: at, count: group.pages.length };
      }),
    };
  })();
  /** A Progetti del cliente row: the canvas scrolls to that case. */
  const selectGroup = (key: string) => {
    canvasRef.current?.querySelector(`[data-canvas-group="${key}"]`)?.scrollIntoView?.({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" });
  };
  /** The page the tools act on: its part's template and values (Story 4.12a), else the document's. */
  const toolPart = partOfPage(toolPage?.pageKey);
  const toolTemplate = toolPart?.template ?? template;

  return (
    <div data-editable={editable} className="relative flex h-dvh flex-col overflow-hidden bg-surface text-foreground">
      {filed?.element}
      <p className="m-auto max-w-prose p-8 text-center font-body text-base text-foreground lg:hidden">{it.configurator.narrowScreen}</p>

      <div className="hidden min-h-0 flex-1 flex-col lg:flex">
        <span id={SOON_ID} hidden>
          {it.configurator.soon}
        </span>
        <TopBar
          header={filed === null ? header : { name: header.name, code: header.code, ...(ownStatus === undefined ? {} : { status: ownStatus }) }}
          // A case's name only (owner 2026-12-04): the client modes keep theirs as plain text.
          onRename={canRename ? (name) => void renameTo(name) : undefined}
          statusAction={filed === null && subject.kind === "case" ? statusAction : undefined}
          back={back}
          formatId={formatId}
          onFormat={pickFormat}
          onSoon={soon}
          preview={preview}
          onPreview={togglePreview}
          previewRef={previewButton}
          save={doc.save}
          canUndo={doc.canUndo}
          canRedo={doc.canRedo}
          onUndo={undo}
          onRedo={redo}
          approval={
            canApprove
              ? { blocker: approvalBlocker, pending: approving, onApprove: () => setConfirmApproval(true) }
              : undefined
          }
          approvedCase={approvedCase}
          discardAction={filed === null && subject.kind === "case" ? discardAction : undefined}
          // Story 4.12a: a client's file with no intro ready has nothing to approve.
          hideApproval={fileMode && ownPart === null}
          update={
            canUpdate
              ? { blocker: approvalBlocker, pending: copyBusy, onUpdate: () => void updateApproved(), onDiscard: () => setConfirmCopy("discard") }
              : undefined
          }
          // Owner 2026-11-30: Esporta on an approved case; the top bar hides it while a copy is pending (kept
          // mounted, so a file still being made reaches the browser after the first edit).
          exportAction={
            approvedCase && exportCase !== undefined ? (
              <CaseShareButton caseId={exportCase.caseId} shareCaseId={exportCase.shareCaseId} name={exportCase.name} currentFormat={formatId} />
            ) : undefined
          }
        />
        {(canApprove || canUpdate) && (
          <OverflowReport template={ownPart?.template ?? template} formats={measuredFormats} assets={assets} values={valuesOf(ownPart ?? undefined)} onReport={onOverflowReport} />
        )}
        {/* Outside the client's file, mounted only while asking (the Pagine bin): a closed one would still be in the page. */}
        {(fileMode || confirmDelete !== null) && (
          <Dialog
            open={confirmDelete !== null}
            onClose={() => setConfirmDelete(null)}
            title={it.configurator.file.deleteTitle}
            description={
              confirmDelete === null
                ? ""
                : confirmDelete.part === null
                  ? it.configurator.pages.deleteDescription
                  : fill(it.configurator.file.deleteDescription, { code: confirmDelete.part.code, name: confirmDelete.part.name })
            }
            actions={
              <>
                <button type="button" data-autofocus onClick={() => setConfirmDelete(null)} className={cn(SECONDARY_ACTION, "h-9 px-4")}>
                  {it.configurator.file.deleteCancel}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const pageKey = confirmDelete?.pageKey;
                    const side = confirmDelete?.side === true;
                    setConfirmDelete(null);
                    if (pageKey === undefined) return;
                    // As the bin does: focus goes to the next page's bin, else the previous one's, else Aggiungi pagina
                    // (in Pagine when the bin pressed was there).
                    const at = pages.findIndex((p) => p.pageKey === pageKey);
                    const next = pages[at + 1]?.pageKey ?? pages[at - 1]?.pageKey;
                    removePage(pageKey, true);
                    requestAnimationFrame(() => {
                      const [bin, add] = side ? ["data-thumb-delete", "data-add-page-side"] : ["data-delete-page", "data-add-page"];
                      const root = side ? document : canvasRef.current;
                      const target = (next === undefined ? null : root?.querySelector<HTMLElement>(`[${bin}="${next}"]`)) ?? root?.querySelector<HTMLElement>(`[${add}]`);
                      target?.focus();
                    });
                  }}
                  className={DANGER_ACTION}
                >
                  {it.configurator.file.deleteConfirm}
                </button>
              </>
            }
          />
        )}
        {canUpdate && (
          <Dialog
            open={confirmCopy !== null}
            onClose={() => {
              if (!copyBusy) setConfirmCopy(null);
            }}
            title={it.configurator.approvedEdit.discardTitle}
            description={it.configurator.approvedEdit.discardDescription}
            actions={
              <>
                <button type="button" data-autofocus disabled={copyBusy} onClick={() => setConfirmCopy(null)} className={cn(SECONDARY_ACTION, "h-9 px-4")}>
                  {it.configurator.approvedEdit.cancel}
                </button>
                <button type="button" disabled={copyBusy} onClick={() => void discardCopy()} className={cn(DANGER_ACTION, "disabled:opacity-60")}>
                  {it.configurator.approvedEdit.discardConfirm}
                </button>
              </>
            }
          />
        )}
        {approvedCase && editable && (
          <p className="flex shrink-0 items-center justify-center gap-2 border-b border-border bg-surface-raised px-4 py-2 font-label text-[13px] font-medium text-foreground">
            <BadgeCheck aria-hidden="true" className="size-4 shrink-0 text-foreground-muted" />
            {it.configurator.approvedEdit.banner}
          </p>
        )}
        {canApprove && (
          <>
            <Dialog
              open={confirmApproval}
              onClose={() => {
                if (!approving) setConfirmApproval(false);
              }}
              title={fill(it.configurator.approval.title, { name: header.name })}
              description={clientMode ? it.configurator.clientMode.approvalDescription : it.configurator.approval.description}
              actions={
                <>
                  <button type="button" data-autofocus disabled={approving} onClick={() => setConfirmApproval(false)} className={cn(SECONDARY_ACTION, "h-9 px-4")}>
                    {it.configurator.approval.cancel}
                  </button>
                  <button type="button" disabled={approving} onClick={() => void approve()} className={cn(PRIMARY_ACTION, "disabled:opacity-60")}>
                    {it.configurator.approval.confirm}
                  </button>
                </>
              }
            />
          </>
        )}
        {doc.banner && (
          <div
            role="alert"
            className="flex shrink-0 items-center justify-center gap-2 border-b border-border bg-surface-raised px-4 py-2 font-label text-[13px] font-medium text-danger"
          >
            <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
            {doc.refused === null ? it.configurator.saveBanner : missingMessage(doc.refused, names, clientNames)}
            {doc.refused !== null && canClear(formats, doc.refused) && (
              <button type="button" onClick={removeRefused} className={cn(SECONDARY_ACTION, "ml-2 h-7 px-3 text-[12.5px]")}>
                {it.configurator.media.missing.remove}
              </button>
            )}
          </div>
        )}

        <main
          className="grid min-h-0 flex-1"
          style={{
            gridTemplateColumns: `${leftOpen && !preview ? "312px" : "0px"} minmax(0,1fr) ${rightOpen && !preview ? "224px" : "0px"}`,
            gridTemplateRows: "minmax(0,1fr)",
          }}
        >
          {/* Hidden, not unmounted: the theme switch and the panels' own state survive a hide and Anteprima. */}
          <LeftPanel
            hidden={!leftOpen || preview}
            footer={deleteAction}
            formatId={formatId}
            template={toolTemplate}
            page={toolPage}
            block={block}
            element={element}
            theme={theme}
            editable={editable}
            onTextSettings={textSettings}
            onGroupAlign={groupAlign}
            onAddElement={addFromElementi}
            onDragElement={editable ? setDragging : undefined}
            onRemove={removeSelected}
            onLayout={pickLayout}
            onShuffle={shuffle}
            onBackground={background}
            onBadColour={() => say(it.configurator.edit.badColour)}
            onSoon={soon}
            files={pickable}
            onOpenMedia={openMedia}
            onFit={fitMedia}
            onZoom={zoomMedia}
            onZoomDone={mediaDone}
            onAnimationType={(animation) => patchAnimation({ animation })}
            onAnimationChange={() => {
              if (selection?.blockId !== undefined && selection.elementId !== undefined)
                setAnimationDialog({ pageKey: selection.pageKey, blockId: selection.blockId, elementId: selection.elementId });
            }}
            // Owner 2026-12-14: Adatta brings Dimensione back to 100 %, as it was.
            onAnimationFit={(fit) => patchAnimation(fit === "fit" ? { fit, size: 100 } : { fit })}
            onAnimationSize={(size) => patchAnimation({ size }, true)}
            onAnimationSizeDone={mediaDone}
            onDeletePage={() => {
              if (toolPage !== undefined) removePage(toolPage.pageKey);
            }}
            fieldsPanel={fieldsPanel}
            selectionKey={selection === null ? "" : `${selection.pageKey}/${selection.blockId ?? ""}/${selection.elementId ?? ""}`}
            onHide={() => toggleLeft(false)}
            hideRef={hideLeft}
          />

          <div className="relative col-start-2 row-start-1 min-h-0">
            <Canvas
              // MAC's own opening and closing pages: in the client's file and intro, not in a case's configurator (owner 2026-12-14).
              brand={clientMode}
              formatId={formatId}
              template={template}
              pages={pages}
              pageGroups={clientMode ? "role" : "section"}
              {...(fileGroups === undefined ? {} : { groups: fileGroups })}
              assets={assets}
              values={values}
              selection={selection}
              onSelect={setSelection}
              onPageInView={setInView}
              trial={trial}
              scrollRef={canvasRef}
              preview={preview}
              slide={slide}
              onStep={step}
              instagram={instagram}
              onInstagram={setInstagram}
              caption={header.name}
              animateTexts={textAnim}
              onAnimateTexts={setTextAnim}
              reducedMotion={still}
              editable={editable}
              editing={preview ? null : editing}
              onEditRequest={requestEdit}
              onTextInput={textInput}
              onTextDone={textDone}
              onFieldCommit={fieldCommit}
              onPreviewPick={preview ? previewPick : undefined}
              onResize={resize}
              onPlaceMedia={editable ? (target, assetId) => placeFile(target, assetId, "before") : undefined}
              onCrop={cropMedia}
              onCropDone={mediaDone}
              onDeletePage={editable ? removePage : undefined}
              onRestorePage={editable ? restorePage : undefined}
              restorable={restorable}
              onAddPage={editable ? addNewPage : undefined}
              dragging={dragging}
              onDragSource={editable ? setDragging : undefined}
              onCanvasDrop={editable ? canvasDrop : undefined}
            />
            <StatusMessage message={message} />
            <AnimationDialog
              open={animationDialog !== null}
              formatId={formatId}
              template={templateOf(animationDialog?.pageKey)}
              assets={assets}
              values={valuesOf(partOfPage(animationDialog?.pageKey))}
              files={pickable}
              initial={animationInitial}
              onSubmit={submitAnimation}
              onClose={() => setAnimationDialog(null)}
            />
            <MediaPickerDialog
              kind={mediaPicker?.kind ?? null}
              subject={subject}
              files={files}
              clientFiles={clientMedia}
              rules={mediaRules}
              assets={assets}
              onPage={onPageIds}
              say={say}
              onPick={(file) => {
                if (mediaPicker !== null) placeLatest.current(mediaPicker.target, file.id, "end");
              }}
              onListed={listed}
              onUploaded={() => setMediaRefresh((n) => n + 1)}
              onClose={() => setMediaPicker(null)}
            />
            <MockupDialog
              open={mockupTarget !== null}
              files={pickable}
              assets={assets}
              fileName={`mockup-${header.code}`}
              onInsert={insertMockup}
              {...(mockupInitial === undefined ? {} : { initial: mockupInitial })}
              onClose={() => setMockupTarget(null)}
            />
            {!leftOpen && !preview && (
              <button
                ref={showLeft}
                type="button"
                onClick={() => toggleLeft(true)}
                aria-label={it.configurator.panels.showLeft}
                title={it.configurator.panels.show}
                className={cn(ICON_BUTTON, "absolute top-3 left-3 z-10 bg-surface-raised text-foreground shadow-card")}
              >
                <PanelLeft aria-hidden="true" className="size-4" />
              </button>
            )}
            {!rightOpen && !preview && (
              <button
                ref={showRight}
                type="button"
                onClick={() => toggleRight(true)}
                aria-label={it.configurator.panels.showRight}
                title={it.configurator.panels.show}
                className={cn(ICON_BUTTON, "absolute top-3 right-3 z-10 bg-surface-raised text-foreground shadow-card")}
              >
                <PanelRight aria-hidden="true" className="size-4" />
              </button>
            )}
          </div>

          <RightPanel
            hidden={!rightOpen || preview}
            brand={clientMode}
            formatId={formatId}
            template={template}
            pages={pages}
            assets={assets}
            values={values}
            currentPageKey={selectedPage?.pageKey}
            onSelectPage={selectPage}
            onMovePage={editable ? reorderPage : undefined}
            onDeletePage={editable ? askRemovePage : undefined}
            onAddPage={editable ? addNewPage : undefined}
            subject={subject}
            pageGroups={clientMode ? "role" : "section"}
            {...(filePagine === undefined ? {} : { file: filePagine, onSelectGroup: selectGroup })}
            {...(filed?.moveCase === undefined || trial ? {} : { onMoveProject: filed.moveCase })}
            media={media}
            clientMedia={clientMedia}
            mediaRules={mediaRules}
            say={say}
            tab={rightTab}
            onTab={setRightTab}
            mediaTabRef={mediaTab}
            onPickMedia={editable ? pickFile : undefined}
            onMediaListed={listed}
            mediaRemoval={removal}
            mediaRefresh={mediaRefresh}
            onHide={() => toggleRight(false)}
            hideRef={hideRight}
          />
        </main>
      </div>
    </div>
  );
}

/** Every format's pages with `assetIds` forgotten (`forgetAssets`); `formats` itself when no page names them. */
function forgetAssetsIn(formats: Formats, assetIds: readonly string[]): Formats {
  let changed = false;
  const next = Object.fromEntries(
    Object.entries(formats).map(([id, pages]) => {
      const out = forgetAssets(pages, assetIds);
      if (out !== pages) changed = true;
      return [id, out];
    }),
  ) as Formats;
  return changed ? next : formats;
}

/** A field change shown before the page reloads (Story 4.3d): on the loaded values and fields it was made on. */
interface FieldShown {
  base: BoundValues;
  baseFields: AnyEditableFields | undefined;
  values: BoundValues;
  fields: AnyEditableFields;
}

/** The selection of element `elementId` of page `pageKey`, with its block. */
function selectionOf(pages: readonly Page[], pageKey: string, elementId: string): Selection {
  const page = pages.find((p) => p.pageKey === pageKey);
  const block = page?.blocks.find((b) => findElement(b.elements, elementId) !== undefined);
  return block === undefined ? { pageKey } : { pageKey, blockId: block.blockId, elementId };
}

/** The refused-file banner's words: the file's name when it was listed this session, else "Un file"; several by count. */
function missingMessage(refused: readonly string[], names: ReadonlyMap<string, string>, clientNames: ReadonlyMap<string, string>): string {
  const t = it.configurator.media.missing;
  if (refused.length > 1) return fill(t.many, { n: refused.length });
  const id = refused[0]!.toLowerCase();
  return fill(t.one, { name: names.get(id) ?? clientNames.get(id) ?? t.unknown });
}

/** Whether **Togli dalla pagina** would change anything: some image or video shows a refused file. */
const canClear = (formats: Formats, refused: readonly string[]) => Object.values(formats).some((pages) => clearAssets(pages, refused) !== pages);
