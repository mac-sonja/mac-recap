"use client";

import { Film, ImageIcon, Star, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import { DANGER_ACTION, SECONDARY_ACTION } from "@/app/_components/button-styles";
import { Dialog } from "@/app/_components/dialog";
import { confirmAssetUpload, listAssets, presignAssetUpload, removeAsset, setAssetFavourite } from "@/app/(tool)/case-studies/actions";
import { confirmClientMaterialUpload, listClientMaterial, removeClientMaterial, requestClientMaterialUpload } from "@/app/(tool)/clients/actions";
import type { ListedAsset } from "@/modules/material";
import type { RenderAsset } from "@/modules/rendering";
import { fill, it } from "@/shared/i18n/it";
import { cn } from "@/shared/utils";
import { acceptFor, normalizeContentType, uploadFile } from "../../_lib/upload";
import { THUMBNAIL_POLL_MAX_MS, THUMBNAIL_POLL_MS } from "../material-step";
import { clientMediaOf, formatLength, isMedia, MEDIA_DRAG_TYPE, type MediaUploadRules } from "./media-files";
import { EYEBROW } from "./styles";
import type { Subject } from "./use-document";

const copy = it.configurator.media;

/** A stable empty list, so the default keeps its identity across renders. */
const NO_FILES: readonly ListedAsset[] = [];

const listClass = (view: "grid" | "list", columns: 2 | 3) =>
  view === "grid" ? cn("grid gap-2", columns === 3 ? "grid-cols-3" : "grid-cols-2") : "flex flex-col gap-0.5";

/** A video's display copy, whose metadata gives its length. */
const videoUrlOf = (assets: Readonly<Record<string, RenderAsset>>, id: string) => (assets[id]?.kind === "video" ? assets[id]?.url : undefined);
const materialCopy = it.wizard.material;
const clientCopy = it.clientPanel.images;

/** A video's length, read in the browser from its metadata; null until known (or without a URL). */
function useVideoLength(url: string | undefined): number | null {
  const [length, setLength] = useState<{ url: string; seconds: number } | null>(null);
  useEffect(() => {
    if (url === undefined) return;
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    const read = () => {
      if (Number.isFinite(video.duration)) setLength({ url, seconds: video.duration });
    };
    video.addEventListener("loadedmetadata", read);
    video.src = url;
    return () => {
      video.removeEventListener("loadedmetadata", read);
      video.removeAttribute("src");
    };
  }, [url]);
  return length !== null && length.url === url ? length.seconds : null;
}

function MediaTile({
  file,
  view,
  onPage,
  videoUrl,
  onStar,
  onRemove,
  onPick,
}: {
  file: ListedAsset;
  view: "grid" | "list";
  onPage: boolean;
  videoUrl: string | undefined;
  /** The favourite star; undefined for a client file (Story 4.5c-2: no star there). */
  onStar?: (file: ListedAsset) => void;
  /** The bin (owner 2026-12-04); undefined on a file the tab doesn't own, or for a role that may not remove it. */
  onRemove?: (file: ListedAsset) => void;
  /** A click: the file goes on the page (Story 4.5b); undefined while nothing can be placed. */
  onPick: ((file: ListedAsset) => void) | undefined;
}) {
  const seconds = useVideoLength(file.kind === "video" ? videoUrl : undefined);
  const length = seconds === null ? null : formatLength(seconds);
  // An expired or broken thumbnail URL falls back to the type icon.
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
  const thumbnail = file.thumbnailUrl !== null && file.thumbnailUrl !== brokenUrl ? file.thumbnailUrl : null;
  const star = file.isFavourite ? copy.favourite.remove : copy.favourite.add;
  const grid = view === "grid";
  // With somewhere to put it, the thumbnail and name are one button; the star stays its own.
  const Pick = onPick === undefined ? "span" : "button";
  const notes = [onPage ? copy.onPage : null, length !== null ? fill(copy.videoLength, { length }) : null].filter((note) => note !== null);

  return (
    <li
      data-media={file.id}
      data-on-page={onPage ? "" : undefined}
      draggable={onPick !== undefined}
      onDragStart={(event) => {
        // The id in a private type: the canvas takes it, the drop zone and the browser ignore it.
        event.dataTransfer.setData(MEDIA_DRAG_TYPE, file.id);
        event.dataTransfer.effectAllowed = "copy";
      }}
      className={cn(
        "group relative flex min-w-0 rounded-xl transition-colors duration-150",
        grid ? "flex-col gap-1.5 bg-surface-control p-1.5 hover:bg-surface-selected" : "flex-row items-center gap-2.5 px-1.5 py-1 hover:bg-surface-hover",
      )}
    >
      <Pick
        {...(onPick === undefined ? {} : { type: "button" as const, title: copy.place, onClick: () => onPick(file) })}
        className={cn(
          "flex min-w-0 rounded-lg text-left outline-none focus-visible:outline-2 focus-visible:outline-focus-ring",
          grid ? "flex-col gap-1.5" : "flex-1 flex-row items-center gap-2.5",
          onPick !== undefined && "cursor-pointer",
        )}
      >
        <span className={cn("relative grid shrink-0 place-items-center overflow-hidden bg-surface-selected text-foreground-muted", grid ? "aspect-square w-full rounded-lg" : "size-9 rounded-md")}>
          {thumbnail !== null ? (
            // A presigned GET of the thumbnail rendition, or of an image's original; no next/image (as the Material step).
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumbnail} alt="" onError={() => setBrokenUrl(thumbnail)} className="absolute inset-0 size-full object-cover" />
          ) : file.kind === "video" ? (
            <Film aria-hidden="true" className="size-4" />
          ) : (
            <ImageIcon aria-hidden="true" className="size-4" />
          )}
          {grid && file.kind === "video" && (
            <span aria-hidden="true" className="absolute bottom-1.5 left-1.5 rounded-[5px] bg-scrim/60 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-surface-inverse-foreground">
              {length === null ? "▶" : `▶ ${length}`}
            </span>
          )}
        </span>
        <small className="min-w-0 flex-1 truncate font-label text-[12.5px] text-foreground-muted">
          {onPage && (
            <span aria-hidden="true" className="text-accent">
              {"● "}
            </span>
          )}
          {file.originalFileName}
          {notes.length > 0 && <span className="sr-only">{`, ${notes.join(", ")}`}</span>}
        </small>
      </Pick>
      {(onStar !== undefined || onRemove !== undefined) && (
        <span className={cn("flex shrink-0 items-center gap-1", grid && "absolute top-3 right-3")}>
          {onRemove !== undefined && (
            <button
              type="button"
              aria-label={fill(copy.remove.label, { name: file.originalFileName })}
              title={copy.remove.confirm}
              data-remove
              onClick={() => onRemove(file)}
              className={cn(
                "grid size-6 shrink-0 place-items-center rounded-full transition-[opacity,color] duration-150 active:scale-[0.97]",
                grid
                  ? "bg-scrim/60 text-surface-inverse-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                  : "text-foreground-muted hover:text-danger",
              )}
            >
              <Trash2 aria-hidden="true" className="size-3" />
            </button>
          )}
          {onStar !== undefined && (
            <button
              type="button"
              aria-pressed={file.isFavourite}
              aria-label={`${star}: ${file.originalFileName}`}
              title={star}
              onClick={() => onStar(file)}
              className={cn(
                "grid size-6 shrink-0 place-items-center rounded-full transition-opacity duration-150 active:scale-[0.97]",
                grid
                  ? "bg-scrim/60 text-surface-inverse-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100 aria-pressed:opacity-100 aria-pressed:text-primary"
                  : "text-foreground-muted hover:text-foreground aria-pressed:text-foreground-strong",
              )}
            >
              <Star aria-hidden="true" className={cn("size-3", file.isFavourite && "fill-current")} />
            </button>
          )}
        </span>
      )}
    </li>
  );
}

/** How one presign → PUT → confirm attempt ended. */
type Attempt =
  | { kind: "done" }
  | { kind: "storage" }
  | { kind: "rejected"; message: string }
  /** `unconfirmed`: confirm threw or answered 5xx, so this asset may have been stored anyway. */
  | { kind: "retry"; unconfirmed?: string };

/** The Media tab's bin (owner 2026-12-04), given only for a role that may remove the tab's own files. */
export interface MediaRemoval {
  /** Client mode: the client's minimum images; an image removal going below it is asked about first. */
  minImages?: number;
  /**
   * Where the file is on the pages, any format: `page` asks first; `locked` (a page that can't be
   * edited here, in the client's file) refuses the removal, since the file couldn't be taken off.
   */
  usedOnPage: (assetId: string) => "none" | "page" | "locked";
  /** The server removed it (or it was already gone): it leaves the pages too. */
  onRemoved: (file: ListedAsset) => void;
}

export interface MediaTabProps {
  hidden: boolean;
  /**
   * Whose files the tab lists and uploads to: the case's (Story 4.5a), or in client mode
   * (Story 4.11a) the intro's client's, under "Del cliente", with no star.
   */
  subject: Subject;
  /** The case's images and videos, oldest first, as the page listed them; client mode: the client's, in position order. */
  initialFiles: readonly ListedAsset[];
  /**
   * The client's images and videos, in position order (Story 4.5c-2): the "Del cliente"
   * group below the case's files, hidden when there are none. Placed like the case's; no
   * star, no removal, never uploaded to from here. Client mode (Story 4.11a): the images and
   * videos of the client's cases, under "Dalle sue case", placed the same way.
   */
  clientFiles?: readonly ListedAsset[];
  rules: MediaUploadRules;
  /** By asset id: a video's `url` gives its length. */
  assets: Readonly<Record<string, RenderAsset>>;
  /** Lowercased ids on a page of the format in view. */
  onPage: ReadonlySet<string>;
  query: string;
  view: "grid" | "list";
  /** A message at the top of the canvas. */
  say: (text: string) => void;
  /** A tile clicked: the file goes on the page (Story 4.5b); undefined while nothing can be placed (tiles neither click nor drag). */
  onPick?: (file: ListedAsset) => void;
  /** The case's images and videos as read again (after an upload, or while thumbnails are made). */
  onListed?: (files: readonly ListedAsset[]) => void;
  /** The bin on the tab's own files (never on the second group's); undefined: no bin. */
  removal?: MediaRemoval;
  /** Bumped when a file reached the Media from elsewhere (a mockup's Inserisci): the files are read again, then polled while its thumbnail is made. */
  refresh?: number;
  /** Only images, or only videos (the Sostituisci dialog, owner 2026-12-14); undefined: both. */
  kind?: "image" | "video";
  /** `list`: the files without the drop zone; `upload`: the drop zone alone, filling the tab; undefined: both. */
  part?: "list" | "upload";
  /** The files an upload just added, once listed (the Sostituisci dialog places the first). */
  onUploaded?: (files: readonly ListedAsset[]) => void;
  /** Tiles per row in the grid view: 3 in the Cambia immagine dialog (owner 2026-12-14), else 2. */
  columns?: 2 | 3;
}

/**
 * The right panel's **Media** tab (Story 4.5a, mockup `renderRight`): the case's images and
 * videos, oldest first, filtered by **Cerca** on file name, as tiles or a list. A file on a
 * page of the format in view is marked (●), a video shows its length. The star sets the
 * favourite (the server records the event; status never changes), at once, put back with a
 * message on failure. The drop zone at the foot uploads images and videos to the case's
 * material with Story 2.7's rules: each file presigned, sent and confirmed, retried once;
 * a refused file is named in one message at the end. Then the list is read again, and
 * again every few seconds while a thumbnail is being made. A tile clicked or dragged onto a
 * block puts its file on the page (Story 4.5b). Below them, under "Del cliente", the
 * client's images and videos (Story 4.5c-2): filtered and placed the same way, with no star;
 * the group is hidden when the client has none (or none matches **Cerca**). Kept mounted
 * while hidden, so uploads and stars survive a tab switch.
 *
 * Client mode (Story 4.11a): the client's own files come first, under "Del cliente", with no
 * star; the drop zone uploads to the client's material within its file limit ("Finiscono nei
 * Media di questo cliente."). Below them, under "Dalle sue case", its cases' images and videos:
 * placed like the others, never uploaded to or starred.
 *
 * Removal (owner 2026-12-04): for a role that may, a bin on each of the tab's own files (the
 * case's; client mode: the client's), never on the second group's. The file leaves the list at
 * once and is soft-deleted, with no undo; already gone counts as removed; a failure puts the tile
 * back with a message. A file on any page, or a client image that would leave fewer than the
 * minimum, is asked about first in a dialog; once removed it leaves every page too.
 */
export function MediaTab({
  hidden,
  subject,
  initialFiles,
  clientFiles = NO_FILES,
  rules,
  assets,
  onPage,
  query,
  view,
  say,
  onPick,
  onListed,
  removal,
  refresh = 0,
  kind,
  part,
  onUploaded,
  columns = 2,
}: MediaTabProps) {
  const [files, setFiles] = useState<readonly ListedAsset[]>(initialFiles);
  /** The ids listed now: an upload tells the files it added from those it found. */
  const listedIds = useRef<ReadonlySet<string>>(new Set());
  useEffect(() => {
    listedIds.current = new Set(files.map((f) => f.id));
  }, [files]);
  const [uploading, setUploading] = useState(0);
  const [storageOff, setStorageOff] = useState(false);
  const [over, setOver] = useState(false);
  const [pollWindow, setPollWindow] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const depth = useRef(0);
  const favouriteBusy = useRef(new Set<string>());
  /** Ids being removed: a second press sends nothing. */
  const removeBusy = useRef(new Set<string>());
  /** Ids removed or being removed: a listing that crosses the removal doesn't bring them back. */
  const removedIds = useRef(new Set<string>());
  /** The removal being asked about: the file, and why (on a page, below the client's minimum). */
  const [asking, setAsking] = useState<{ file: ListedAsset; onPage: boolean; belowMin: boolean } | null>(null);
  /** After a removal, where focus goes once the tile has left: the next tile's bin, else the previous one's, else the list (`id` null). */
  const focusAfter = useRef<{ id: string | null } | null>(null);
  const listRoot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const target = focusAfter.current;
    if (target === null) return;
    focusAfter.current = null;
    const bin = target.id === null ? null : listRoot.current?.querySelector<HTMLElement>(`[data-media="${target.id}"] [data-remove]`);
    (bin ?? listRoot.current)?.focus();
  });
  const unmounted = useRef(false);
  const hintId = useId();
  const clientHeadingId = useId();
  const ownHeadingId = useId();
  /** Story 4.11a: the files are the client's, the second group its cases'. */
  const clientMode = subject.kind !== "case";
  /** The latest render assets: a fresh client listing takes its tiles' pictures from them. */
  const assetsNow = useRef(assets);
  useEffect(() => {
    assetsNow.current = assets;
  });

  useEffect(() => {
    unmounted.current = false;
    return () => {
      unmounted.current = true;
    };
  }, []);

  const q = query.trim().toLocaleLowerCase("it");
  const matches = (file: ListedAsset) => (kind === undefined || file.kind === kind) && (q === "" || file.originalFileName.toLocaleLowerCase("it").includes(q));
  const shown = files.filter(matches);
  const clientShown = clientFiles.filter(matches);

  /** The client's files, read again (client mode): shaped as the case's, never starred. */
  async function relistClient(clientId: string): Promise<readonly ListedAsset[] | null> {
    const fresh = await listClientMaterial({ clientId });
    if (!fresh.ok || unmounted.current) return null;
    // A file not drawn yet keeps the tab polling (as a case file waiting for its thumbnail), so its rendition is read once made.
    const media = clientMediaOf(fresh.value, assetsNow.current)
      .filter((f) => !removedIds.current.has(f.id))
      .map((f) => ({ ...f, thumbnailPending: !(f.id in assetsNow.current) }));
    setFiles(media);
    onListed?.(media);
    return media;
  }

  /** Reads the case's files (client mode: the client's) again; the list keeps what it had on a failure. */
  async function relist(): Promise<readonly ListedAsset[] | null> {
    try {
      if (subject.kind !== "case") return await relistClient(subject.clientId);
      const fresh = await listAssets({ caseId: subject.id });
      if (!fresh.ok || unmounted.current) return null;
      const media = fresh.value.filter((f) => isMedia(f) && !removedIds.current.has(f.id));
      // A star still saving keeps the value it shows.
      setFiles((current) => {
        const shownStar = new Map(current.map((f) => [f.id, f.isFavourite]));
        return media.map((f) => (favouriteBusy.current.has(f.id) && shownStar.has(f.id) ? { ...f, isFavourite: shownStar.get(f.id) as boolean } : f));
      });
      onListed?.(media);
      return media;
    } catch {
      return null;
    }
  }

  // While a file waits for its thumbnail, re-list every THUMBNAIL_POLL_MS, for at most THUMBNAIL_POLL_MAX_MS.
  const waiting = files.some((file) => file.thumbnailPending);
  useEffect(() => {
    if (!waiting) return;
    let stopped = false;
    let handle: ReturnType<typeof setTimeout> | undefined;
    const deadline = Date.now() + THUMBNAIL_POLL_MAX_MS;
    const tick = async () => {
      await relist();
      if (stopped || Date.now() + THUMBNAIL_POLL_MS > deadline) return;
      handle = setTimeout(() => void tick(), THUMBNAIL_POLL_MS);
    };
    handle = setTimeout(() => void tick(), THUMBNAIL_POLL_MS);
    return () => {
      stopped = true;
      clearTimeout(handle);
    };
    // relist reads only the case id and state setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting, pollWindow]);

  // A file put in the Media from elsewhere: read the files again; a new poll window if its thumbnail is still being made.
  useEffect(() => {
    if (refresh === 0) return;
    void relist().then(() => setPollWindow((n) => n + 1));
    // relist reads only the case id and state setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refresh]);

  async function star(file: ListedAsset) {
    if (favouriteBusy.current.has(file.id)) return;
    favouriteBusy.current.add(file.id);
    const next = !file.isFavourite;
    const set = (value: boolean) => setFiles((current) => current.map((f) => (f.id === file.id ? { ...f, isFavourite: value } : f)));
    set(next);
    try {
      const saved = await setAssetFavourite({ caseId: subject.id, assetId: file.id, isFavourite: next });
      if (!saved.ok) throw new Error(saved.error.code);
    } catch {
      if (!unmounted.current) {
        set(!next);
        say(materialCopy.errors.favourite);
      }
    } finally {
      favouriteBusy.current.delete(file.id);
    }
  }

  /** The bin: removes at once, or asks first when the file is on a page or a client image would go below the minimum. */
  function askRemove(file: ListedAsset) {
    if (removal === undefined || removeBusy.current.has(file.id)) return;
    const where = removal.usedOnPage(file.id);
    if (where === "locked") {
      say(copy.remove.locked);
      return;
    }
    const onPageNow = where === "page";
    const images = files.filter((f) => f.kind === "image").length;
    const belowMin = clientMode && removal.minImages !== undefined && file.kind === "image" && images - 1 < removal.minImages;
    if (onPageNow || belowMin) setAsking({ file, onPage: onPageNow, belowMin });
    else void remove(file);
  }

  async function remove(file: ListedAsset) {
    if (removal === undefined || removeBusy.current.has(file.id)) return;
    removeBusy.current.add(file.id);
    removedIds.current.add(file.id);
    const index = files.findIndex((f) => f.id === file.id);
    const at = shown.findIndex((f) => f.id === file.id);
    focusAfter.current = { id: (shown[at + 1] ?? shown[at - 1])?.id ?? null };
    setFiles((current) => current.filter((f) => f.id !== file.id));
    let ok: boolean;
    try {
      const removed =
        subject.kind !== "case"
          ? await removeClientMaterial({ clientId: subject.clientId, assetId: file.id })
          : await removeAsset({ caseId: subject.id, assetId: file.id });
      // NOT_FOUND: it is already gone, which is what was asked.
      ok = removed.ok || removed.error.code === "NOT_FOUND";
    } catch {
      ok = false;
    }
    removeBusy.current.delete(file.id);
    if (ok) {
      removal.onRemoved(file);
      if (!unmounted.current) say(fill(materialCopy.announce.removed, { name: file.originalFileName }));
      return;
    }
    removedIds.current.delete(file.id);
    if (unmounted.current) return;
    setFiles((current) => {
      if (current.some((f) => f.id === file.id)) return current;
      const next = [...current];
      next.splice(Math.min(Math.max(index, 0), next.length), 0, file);
      return next;
    });
    say(materialCopy.errors.remove);
  }

  const rejections: Readonly<Record<string, string>> = {
    FILE_TOO_LARGE: fill(materialCopy.errors.tooLarge, { size: Math.round(rules.maxFileBytes / (1024 * 1024)) }),
    FILE_TYPE_NOT_ALLOWED: copy.errors.type,
    UPLOAD_REJECTED: materialCopy.errors.rejected,
    // Client mode (Story 4.11a): the client panel's own messages.
    ...(rules.maxFiles === undefined ? {} : { CLIENT_MATERIAL_LIMIT: fill(clientCopy.errors.limit, { max: rules.maxFiles }) }),
    ...(rules.imagePixels === undefined ? {} : { CLIENT_IMAGE_SIZE_INVALID: fill(clientCopy.errors.pixels, rules.imagePixels) }),
  };

  function classify(code: string): Attempt {
    if (code === "STORAGE_NOT_CONFIGURED") return { kind: "storage" };
    return Object.hasOwn(rejections, code) ? { kind: "rejected", message: rejections[code] } : { kind: "retry" };
  }

  async function attempt(file: File, contentType: string): Promise<Attempt> {
    let confirming: string | undefined;
    try {
      const presigned =
        subject.kind !== "case"
          ? await requestClientMaterialUpload({ clientId: subject.clientId, contentType, sizeBytes: file.size })
          : await presignAssetUpload({ caseId: subject.id, contentType, sizeBytes: file.size });
      if (!presigned.ok) return classify(presigned.error.code);
      const { assetId, url, method, headers } = presigned.value;
      await uploadFile({ url, method, headers }, file, () => {});
      confirming = assetId;
      const confirmed =
        subject.kind !== "case"
          ? await confirmClientMaterialUpload({ clientId: subject.clientId, assetId, contentType, fileName: file.name })
          : await confirmAssetUpload({ caseId: subject.id, assetId, contentType, fileName: file.name });
      if (!confirmed.ok) {
        const outcome = classify(confirmed.error.code);
        return outcome.kind === "retry" && confirmed.status >= 500 ? { kind: "retry", unconfirmed: assetId } : outcome;
      }
      return { kind: "done" };
    } catch {
      return { kind: "retry", unconfirmed: confirming };
    }
  }

  /** One file, retried once; a confirm that failed late counts as done when the asset was stored after all. */
  async function uploadOne(file: File, contentType: string): Promise<Attempt> {
    let outcome: Attempt = { kind: "retry" };
    for (let tries = 0; tries < 2 && outcome.kind === "retry"; tries++) {
      outcome = await attempt(file, contentType);
      const unconfirmed = outcome.kind === "retry" ? outcome.unconfirmed : undefined;
      if (unconfirmed !== undefined) {
        const stored = await relist();
        if (stored?.some((f) => f.id === unconfirmed) === true) return { kind: "done" };
      }
    }
    return outcome.kind === "retry" ? { kind: "rejected", message: materialCopy.errors.failed } : outcome;
  }

  async function upload(dropped: File[]) {
    if (storageOff) {
      say(materialCopy.errors.storage);
      return;
    }
    const lines: string[] = [];
    const accepted: { file: File; contentType: string }[] = [];
    for (const file of dropped) {
      const contentType = normalizeContentType(file, rules.contentTypes);
      if (contentType === null) lines.push(fill(materialCopy.announce.error, { name: file.name, message: copy.errors.type }));
      else if (file.size > rules.maxFileBytes) lines.push(fill(materialCopy.announce.error, { name: file.name, message: rejections.FILE_TOO_LARGE }));
      else accepted.push({ file, contentType });
    }

    setUploading((n) => n + accepted.length);
    const outcomes = await Promise.all(
      accepted.map(async ({ file, contentType }) => {
        const outcome = await uploadOne(file, contentType);
        if (!unmounted.current) setUploading((n) => n - 1);
        return { name: file.name, outcome };
      }),
    );
    if (unmounted.current) return;

    const done = outcomes.filter(({ outcome }) => outcome.kind === "done");
    if (outcomes.some(({ outcome }) => outcome.kind === "storage")) {
      setStorageOff(true);
      lines.push(materialCopy.errors.storage);
    }
    for (const { name, outcome } of outcomes) {
      if (outcome.kind === "rejected") lines.push(fill(materialCopy.announce.error, { name, message: outcome.message }));
    }
    if (done.length > 0) {
      const before = listedIds.current;
      const fresh = await relist();
      const added = fresh?.filter((f) => !before.has(f.id)) ?? [];
      if (added.length > 0) onUploaded?.(added);
      setPollWindow((n) => n + 1);
      lines.unshift(done.length === 1 ? fill(materialCopy.announce.done, { name: done[0].name }) : fill(copy.uploaded, { n: done.length }));
    }
    if (lines.length > 0) say(lines.join(" "));
  }

  function browse() {
    if (!storageOff) input.current?.click();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      browse();
    }
  }

  function onDragOver(event: DragEvent<HTMLDivElement>) {
    // A tile dragged back over the tab is not an upload.
    if (event.dataTransfer.types.includes(MEDIA_DRAG_TYPE)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = storageOff ? "none" : "copy";
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    depth.current = 0;
    setOver(false);
    const dropped = [...event.dataTransfer.files];
    if (dropped.length > 0) void upload(dropped);
  }

  const closeAsking = () => setAsking(null);
  return (
    <>
      {/* Files dropped anywhere on the tab upload too: the browser never opens them in place of the configurator. */}
      <div hidden={hidden} onDragOver={onDragOver} onDrop={onDrop} className="flex min-h-0 flex-1 flex-col">
        <div ref={listRoot} tabIndex={-1} hidden={part === "upload"} className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto p-3.5 outline-none">
          {shown.length > 0 ? (
            <>
              {clientMode && (
                <h3 id={ownHeadingId} className={EYEBROW}>
                  {copy.clientGroup}
                </h3>
              )}
              <ul {...(clientMode ? { "aria-labelledby": ownHeadingId } : { "aria-label": copy.label })} className={listClass(view, columns)}>
                {shown.map((file) => (
                  <MediaTile
                    key={file.id}
                    file={file}
                    view={view}
                    onPage={onPage.has(file.id.toLowerCase())}
                    videoUrl={videoUrlOf(assets, file.id)}
                    onStar={clientMode ? undefined : (f) => void star(f)}
                    onRemove={removal === undefined ? undefined : askRemove}
                    onPick={onPick}
                  />
                ))}
              </ul>
            </>
          ) : q !== "" && clientShown.length > 0 ? null : kind !== undefined && q === "" ? (
            clientShown.length > 0 ? null : <p className="font-label text-[12.5px] text-foreground-muted">{copy.emptyOfKind[kind]}</p>
          ) : files.length === 0 && (q === "" || clientFiles.length === 0) ? (
            <p className="font-label text-[12.5px] text-foreground-muted">{copy.empty}</p>
          ) : (
            <p className="font-label text-[12.5px] text-foreground-muted">{fill(copy.noMatch, { query: query.trim() })}</p>
          )}
          {clientShown.length > 0 && (
            // A line between the project's media and the client's others (owner, 2026-12-02).
            <div className={cn(shown.length > 0 || q === "" ? "mt-5" : undefined, shown.length > 0 && "border-t border-border pt-4")}>
              <h3 id={clientHeadingId} className={EYEBROW}>
                {clientMode ? copy.casesGroup : copy.clientGroup}
              </h3>
              <ul aria-labelledby={clientHeadingId} className={listClass(view, columns)}>
                {clientShown.map((file) => (
                  <MediaTile
                    key={file.id}
                    file={file}
                    view={view}
                    onPage={onPage.has(file.id.toLowerCase())}
                    videoUrl={videoUrlOf(assets, file.id)}
                    onPick={onPick}
                  />
                ))}
              </ul>
            </div>
          )}
        </div>
        <div
          hidden={part === "list"}
          className={cn("shrink-0 border-t border-border bg-surface-sidebar px-3.5 py-3", part === "upload" && "flex flex-1 flex-col border-t-0 bg-transparent p-0")}
        >
          <div
            role="button"
            tabIndex={storageOff ? -1 : 0}
            aria-label={`${kind === undefined ? copy.drop.lead : copy.drop.leadOfKind[kind]}, ${copy.drop.choose}`}
            aria-describedby={hintId}
            aria-disabled={storageOff || undefined}
            data-drag-over={over ? "" : undefined}
            onClick={browse}
            onKeyDown={onKeyDown}
            onDragEnter={(event) => {
              if (event.dataTransfer.types.includes(MEDIA_DRAG_TYPE)) return;
              depth.current += 1;
              if (!storageOff) setOver(true);
            }}
            onDragLeave={(event) => {
              if (event.dataTransfer.types.includes(MEDIA_DRAG_TYPE)) return;
              // Enter/leave also fire on children; only the last leave ends the drag.
              depth.current = Math.max(0, depth.current - 1);
              if (depth.current === 0) setOver(false);
            }}
            className={cn(
              "cursor-pointer rounded-2xl border-[1.5px] border-dashed border-border-strong bg-surface-hover p-3.5 text-center transition-[border-color,background-color] duration-150",
              part === "upload" && "flex flex-1 flex-col items-center justify-center gap-1 py-10",
              over && "border-accent bg-accent/5",
              storageOff && "cursor-not-allowed opacity-60",
            )}
          >
            <b className="block font-label text-[13.5px] font-semibold text-foreground">{kind === undefined ? copy.drop.lead : copy.drop.leadOfKind[kind]}</b>
            <span id={hintId} aria-live="polite" className="font-label text-[12.5px] text-foreground-muted">
              {uploading > 0 ? fill(copy.drop.uploading, { n: uploading }) : clientMode ? copy.drop.clientHint : copy.drop.hint}
            </span>
          </div>
          <input
            ref={input}
            type="file"
            multiple
            accept={acceptFor(rules.contentTypes)}
            tabIndex={-1}
            className="hidden"
            disabled={storageOff}
            onChange={(event) => {
              const chosen = [...(event.target.files ?? [])];
              // Clear it, so choosing the same file again still fires a change.
              event.target.value = "";
              if (chosen.length > 0) void upload(chosen);
            }}
          />
        </div>
      </div>
      {/* Mounted only while asking: a closed one would still be in the page (its buttons, its dialog element). */}
      {asking !== null && (
        <Dialog
          open
          onClose={closeAsking}
          title={fill(copy.remove.title, { name: asking.file.originalFileName })}
          description={asking.onPage ? copy.remove.onPage : `${fill(copy.remove.belowMin, { min: removal?.minImages ?? 0 })} ${copy.remove.noUndo}`}
          actions={
            <>
              <button type="button" data-autofocus onClick={closeAsking} className={SECONDARY_ACTION}>
                {copy.remove.cancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAsking(null);
                  void remove(asking.file);
                }}
                className={DANGER_ACTION}
              >
                {copy.remove.confirm}
              </button>
            </>
          }
        >
          {asking.onPage && asking.belowMin ? <p className="text-foreground-muted">{fill(copy.remove.belowMin, { min: removal?.minImages ?? 0 })}</p> : null}
        </Dialog>
      )}
    </>
  );
}
