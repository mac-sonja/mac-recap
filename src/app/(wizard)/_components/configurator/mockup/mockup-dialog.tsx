"use client";

import { Download, Film, ImageIcon, Upload } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type PointerEvent } from "react";
import { PRIMARY_ACTION, PRIMARY_ACTION_INACTIVE, SECONDARY_ACTION } from "@/app/_components/button-styles";
import { Dialog } from "@/app/_components/dialog";
import type { MockupSetup } from "@/modules/generation";
import type { ListedAsset } from "@/modules/material";
import type { RenderAsset } from "@/modules/rendering";
import { fill, it } from "@/shared/i18n/it";
import { cn } from "@/shared/utils";
import { EYEBROW, SEG, SEG_BUTTON } from "../styles";
import { exportMockup, loadImage } from "./export-mockup";
import { frame, MAX_ZOOM, MIN_ZOOM, project, type Framing } from "./geometry";
import { MOCKUP_IDS, MOCKUPS, type MockupId } from "./mockups";

const copy = it.configurator.mockup;

/** A case's file dragged from the list: its id. */
const ASSET_MIME = "application/x-mac-asset";

interface Media {
  src: string;
  kind: "image" | "video";
  width: number;
  height: number;
  /** Loaded with CORS, so the PNG can be made (false: shown, but it can't be saved). */
  savable: boolean;
}

const START: Framing = { zoom: 1, x: 0, y: 0 };

export interface MockupDialogProps {
  open: boolean;
  /** The case's images and videos (then the client's): what can be dragged in. */
  files: readonly ListedAsset[];
  /** Full-size URLs of the files, where known; the thumbnail stands in otherwise. */
  assets: Readonly<Record<string, RenderAsset>>;
  /** The PNG's name, without extension (the device is added). */
  fileName: string;
  /**
   * **Inserisci** (owner 2026-12-11): the mockup as a PNG file, to put in the Media and on the page.
   * Resolves true once done (the caller then closes the dialog), false to say it failed and stay open.
   */
  /** True once inserted; "full" when the Media are at their file limit. */
  onInsert: (png: File, setup: MockupSetup) => Promise<boolean | "full">;
  /**
   * A mockup on the page reopened by a double-click (owner 2026-12-11): its device, the file on
   * its screen (shown again if it is still among `files`) and its framing. **Salva** then
   * replaces it. Absent: a new mockup (**Inserisci**).
   */
  initial?: MockupSetup;
  onClose: () => void;
}

/**
 * The mockup generator (Beta, owner 2026-12-11): a hand holding a phone, or a laptop. A case's image or
 * video (or a file from the computer) is dragged onto the screen, or clicked, and sits in the
 * device's perspective; it is moved by dragging, zoomed with the slider, the wheel or + and −,
 * and downloaded as a PNG at the photo's size, or inserted (onInsert): the PNG goes in the Media and on the page as an image.
 */
export function MockupDialog(props: MockupDialogProps) {
  // Mounted only while open, so each opening starts with an empty screen.
  return props.open ? <OpenMockupDialog {...props} /> : null;
}

/** Loads a media and reads its size; with CORS first, else without (it then can't be saved). */
async function readMedia(src: string, kind: "image" | "video"): Promise<Media> {
  const once = (cors: boolean) =>
    new Promise<Media>((resolve, reject) => {
      if (kind === "image") {
        loadImage(src, cors).then((img) => resolve({ src, kind, width: img.naturalWidth, height: img.naturalHeight, savable: cors }), reject);
        return;
      }
      const video = document.createElement("video");
      if (cors) video.crossOrigin = "anonymous";
      video.preload = "metadata";
      video.muted = true;
      video.onloadedmetadata = () => resolve({ src, kind, width: video.videoWidth, height: video.videoHeight, savable: cors });
      video.onerror = () => reject(new Error(`Could not load ${src}`));
      video.src = src;
    });
  const local = src.startsWith("blob:");
  try {
    return await once(!local);
  } catch (error) {
    if (local) throw error;
    return once(false);
  }
}

function OpenMockupDialog({ files, assets, fileName, onInsert, initial, onClose }: MockupDialogProps) {
  const media = useMemo(() => files.filter((f) => f.kind === "image" || f.kind === "video"), [files]);
  const [shown, setShown] = useState<Media | null>(null);
  const [framing, setFraming] = useState<Framing>(START);
  const [over, setOver] = useState(false);
  /** What is being made: the PNG to download, or the one to insert. */
  const [busy, setBusy] = useState<"download" | "insert" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [scale, setScale] = useState(0);
  const [mockupId, setMockupId] = useState<MockupId>(initial?.device ?? MOCKUP_IDS[0]);
  /** The case or client file on the screen; null for a file from the computer, or none. */
  const [sourceId, setSourceId] = useState<string | null>(null);
  const m = MOCKUPS[mockupId];
  const spec = m.spec;

  const wrap = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  /** The latest load: an older one finishing late is dropped. */
  const loading = useRef(0);
  /** A file from the computer's object URL, freed when replaced or on close. */
  const localUrl = useRef<string | null>(null);
  const drag = useRef<{ id: number; at: readonly [number, number]; from: Framing } | null>(null);

  // The photo shrinks to the dialog's width and to the window's height.
  useEffect(() => {
    const el = wrap.current;
    if (el === null) return;
    const measure = () => setScale(Math.min(el.clientWidth / spec.image.width, Math.max(240, window.innerHeight - 300) / spec.image.height));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [spec]);

  useEffect(
    () => () => {
      if (localUrl.current !== null) URL.revokeObjectURL(localUrl.current);
    },
    [],
  );

  const box = shown === null ? null : frame(shown, spec.screen, framing);

  const show = useCallback(async (src: string, kind: "image" | "video", local: boolean, source: string | null = null, start: Framing = START) => {
    const ticket = ++loading.current;
    setProblem(null);
    try {
      const next = await readMedia(src, kind);
      if (ticket !== loading.current) return;
      if (localUrl.current !== null && localUrl.current !== src) URL.revokeObjectURL(localUrl.current);
      localUrl.current = local ? src : null;
      setShown(next);
      setSourceId(source);
      setFraming(start);
    } catch {
      if (ticket !== loading.current) return;
      if (local) URL.revokeObjectURL(src);
      setProblem(copy.loadFailed);
    }
  }, []);

  const showAsset = useCallback(
    (file: ListedAsset) => {
      const src = assets[file.id]?.url ?? file.thumbnailUrl;
      if (src === null || src === undefined) {
        setProblem(copy.loadFailed);
        return;
      }
      void show(src, file.kind === "video" ? "video" : "image", false, file.id);
    },
    [assets, show],
  );

  // Reopened from the page: the same file on the screen, framed as it was left.
  const reopened = useRef(false);
  useEffect(() => {
    if (reopened.current || initial?.sourceId == null) return;
    reopened.current = true;
    const file = media.find((f) => f.id.toLowerCase() === initial.sourceId!.toLowerCase());
    const src = file === undefined ? undefined : (assets[file.id]?.url ?? file.thumbnailUrl);
    if (file === undefined || src == null) return;
    // Once the dialog has drawn: the load sets state when it answers.
    const framed = { zoom: initial.zoom, x: initial.x, y: initial.y };
    void Promise.resolve().then(() => show(src, file.kind === "video" ? "video" : "image", false, file.id, framed));
  }, [assets, initial, media, show]);

  const showLocal = useCallback(
    (file: File | undefined) => {
      if (file === undefined) return;
      const kind = file.type.startsWith("image/") ? "image" : file.type.startsWith("video/") ? "video" : null;
      if (kind === null) {
        setProblem(copy.wrongFile);
        return;
      }
      void show(URL.createObjectURL(file), kind, true);
    },
    [show],
  );

  /** A pointer's place on the flat screen. */
  const onScreen = (clientX: number, clientY: number): readonly [number, number] | null => {
    const el = stage.current;
    if (el === null || scale === 0) return null;
    const rect = el.getBoundingClientRect();
    return project(m.toScreen, (clientX - rect.left) / scale, (clientY - rect.top) / scale);
  };
  const inside = (p: readonly [number, number] | null) => p !== null && p[0] >= 0 && p[1] >= 0 && p[0] <= spec.screen.width && p[1] <= spec.screen.height;

  const zoomBy = (factor: number) => setFraming((f) => ({ ...f, zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, f.zoom * factor)) }));
  const held = (f: Framing) => (shown === null ? f : frame(shown, spec.screen, f).framing);

  // The wheel zooms; a native listener, as React's is passive and the dialog would scroll.
  const hasMedia = shown !== null;
  useEffect(() => {
    const el = stage.current;
    if (el === null || !hasMedia) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const factor = Math.exp(-event.deltaY * 0.002);
      setFraming((f) => ({ ...f, zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, f.zoom * factor)) }));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [hasMedia]);

  const pointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (shown === null || event.button !== 0) return;
    const at = onScreen(event.clientX, event.clientY);
    if (!inside(at) || at === null) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, at, from: held(framing) };
  };
  const pointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (d === null || d.id !== event.pointerId) return;
    const at = onScreen(event.clientX, event.clientY);
    if (at === null) return;
    setFraming({ ...d.from, x: d.from.x + at[0] - d.at[0], y: d.from.y + at[1] - d.at[1] });
  };
  const pointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.id !== event.pointerId) return;
    drag.current = null;
    // What was dragged past the edge springs back to the held framing.
    setFraming((f) => held(f));
  };

  const keyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (shown === null) return;
    const step = event.shiftKey ? 40 : 10;
    const move: Record<string, readonly [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const by = move[event.key];
    if (by !== undefined) {
      event.preventDefault();
      setFraming((f) => held({ ...held(f), x: held(f).x + by[0], y: held(f).y + by[1] }));
    } else if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      zoomBy(1.1);
    } else if (event.key === "-") {
      event.preventDefault();
      zoomBy(1 / 1.1);
    }
  };

  const accepts = (event: DragEvent) => event.dataTransfer.types.includes(ASSET_MIME) || event.dataTransfer.types.includes("Files");
  const dragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!accepts(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setOver(true);
  };
  const drop = (event: DragEvent<HTMLDivElement>) => {
    if (!accepts(event)) return;
    event.preventDefault();
    setOver(false);
    const id = event.dataTransfer.getData(ASSET_MIME);
    const file = id === "" ? undefined : media.find((f) => f.id === id);
    if (file !== undefined) showAsset(file);
    else showLocal(event.dataTransfer.files[0]);
  };

  /** The mockup as a PNG named after the case and device; null (with the problem said) if it can't be made. */
  const makePng = async (): Promise<File | null> => {
    if (shown === null) return null;
    try {
      if (!shown.savable) throw new Error("Not savable.");
      const [photo, frameImage, source] = await Promise.all([
        loadImage(m.photo, false),
        loadImage(m.frame, false),
        shown.kind === "image" ? loadImage(shown.src, !shown.src.startsWith("blob:")) : Promise.resolve(video.current),
      ]);
      if (source === null) throw new Error("No video.");
      const blob = await exportMockup({ spec, toPhoto: m.toPhoto, photo, frameImage, media: source, mediaSize: shown, framing: held(framing) });
      return new File([blob], `${fileName}-${copy.devices[mockupId].toLowerCase()}.png`, { type: "image/png" });
    } catch {
      setProblem(copy.exportFailed);
      return null;
    }
  };

  const download = async () => {
    if (shown === null || busy !== null) return;
    setBusy("download");
    setProblem(null);
    const png = await makePng();
    setBusy(null);
    if (png === null) return;
    const url = URL.createObjectURL(png);
    const a = document.createElement("a");
    a.href = url;
    a.download = png.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const insert = async () => {
    if (shown === null || busy !== null) return;
    setBusy("insert");
    setProblem(null);
    const png = await makePng();
    const kept = held(framing);
    const setup: MockupSetup = { device: mockupId, sourceId, zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, kept.zoom)), x: kept.x, y: kept.y };
    const done = png !== null && (await onInsert(png, setup));
    // On success the dialog closes (and unmounts): nothing more to set.
    if (done === true) return;
    setBusy(null);
    if (png !== null) setProblem(done === "full" ? copy.mediaFull : copy.insertFailed);
  };

  const zoomPercent = Math.round(framing.zoom * 100);
  const width = spec.image.width * scale;
  const height = spec.image.height * scale;

  return (
    <Dialog
      open
      extraWide
      onClose={onClose}
      title={
        <span className="inline-flex items-center gap-2">
          {copy.title}
          <span className="rounded-full bg-surface-control px-2 py-0.5 font-label text-[11px] font-semibold tracking-[0.04em] text-foreground-muted uppercase">
            {copy.beta}
          </span>
        </span>
      }
      description={copy.lead}
      actions={
        <>
          <button type="button" onClick={onClose} className={cn(SECONDARY_ACTION, "mr-auto h-9 px-4")}>
            {copy.cancel}
          </button>
          <button
            type="button"
            aria-disabled={shown === null || busy !== null ? "true" : undefined}
            onClick={() => void download()}
            className={cn(SECONDARY_ACTION, "h-9 px-4 aria-disabled:cursor-not-allowed aria-disabled:opacity-50")}
          >
            <Download aria-hidden="true" className="size-4" />
            {busy === "download" ? copy.downloading : copy.download}
          </button>
          <button
            type="button"
            aria-disabled={shown === null || busy !== null ? "true" : undefined}
            onClick={() => void insert()}
            className={cn(PRIMARY_ACTION, PRIMARY_ACTION_INACTIVE, "aria-disabled:cursor-not-allowed")}
          >
            {initial === undefined ? (busy === "insert" ? copy.inserting : copy.insert) : busy === "insert" ? copy.saving : copy.save}
          </button>
        </>
      }
    >
      <div className="grid grid-cols-[minmax(0,1fr)_14rem] gap-5">
        <div className="min-w-0">
          <div ref={wrap} className="flex w-full justify-center">
            <div
              ref={stage}
              role="group"
              aria-label={copy.stage}
              tabIndex={shown === null ? -1 : 0}
              data-mockup-stage
              data-over={over || undefined}
              onDragOver={dragOver}
              onDragEnter={dragOver}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
              }}
              onDrop={drop}
              onPointerDown={pointerDown}
              onPointerMove={pointerMove}
              onPointerUp={pointerUp}
              onPointerCancel={pointerUp}
              onKeyDown={keyDown}
              style={{ width, height }}
              className={cn(
                "relative shrink-0 touch-none overflow-hidden rounded-lg bg-surface-control outline-offset-2 select-none data-over:outline-2 data-over:outline-accent",
                shown !== null && "cursor-grab active:cursor-grabbing",
              )}
            >
              {scale > 0 && (
                <div className="absolute top-0 left-0 origin-top-left" style={{ width: spec.image.width, height: spec.image.height, transform: `scale(${scale})` }}>
                  {/* Static files from public/: no next/image. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={m.photo} alt="" draggable={false} className="absolute inset-0 size-full" />
                  {shown === null && m.spec.blankWhenEmpty === true && (
                    // A photo whose screen shows sample content (the desktop): blanked while empty, like the phone's.
                    <div
                      aria-hidden="true"
                      className="absolute top-0 left-0 origin-top-left"
                      // The photo's own screen colour, not a theme token (the theme has no plain white): white in both themes.
                      style={{ width: spec.screen.width, height: spec.screen.height, borderRadius: m.borderRadius, transform: m.transform, backgroundColor: "#fff" }}
                    />
                  )}
                  {shown !== null && box !== null && (
                    <div
                      data-mockup-screen
                      className="absolute top-0 left-0 origin-top-left overflow-hidden bg-scrim"
                      style={{ width: spec.screen.width, height: spec.screen.height, borderRadius: m.borderRadius, transform: m.transform }}
                    >
                      {shown.kind === "image" ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          key={shown.src}
                          src={shown.src}
                          alt=""
                          draggable={false}
                          crossOrigin={shown.savable && !shown.src.startsWith("blob:") ? "anonymous" : undefined}
                          className="absolute max-w-none"
                          style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
                        />
                      ) : (
                        <video
                          key={shown.src}
                          ref={video}
                          src={shown.src}
                          crossOrigin={shown.savable && !shown.src.startsWith("blob:") ? "anonymous" : undefined}
                          autoPlay
                          muted
                          loop
                          playsInline
                          className="absolute max-w-none"
                          style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
                        />
                      )}
                    </div>
                  )}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={m.frame} alt="" draggable={false} className="pointer-events-none absolute inset-0 size-full" />
                </div>
              )}
            </div>
          </div>

          <div className="mt-3 flex items-center gap-2.5">
            <label htmlFor="mockup-zoom" className="shrink-0 font-label text-[12.5px] text-foreground-muted">
              {copy.zoom}
            </label>
            <input
              id="mockup-zoom"
              type="range"
              min={MIN_ZOOM * 100}
              max={MAX_ZOOM * 100}
              step={5}
              value={zoomPercent}
              disabled={shown === null}
              aria-valuetext={fill(copy.zoomValue, { n: zoomPercent })}
              onChange={(event) => setFraming((f) => held({ ...f, zoom: Number(event.target.value) / 100 }))}
              className="min-w-0 flex-1 accent-accent disabled:opacity-50"
            />
            <span aria-hidden="true" className="w-11 shrink-0 text-right font-mono text-xs text-foreground-muted">
              {fill(copy.zoomValue, { n: zoomPercent })}
            </span>
            <button
              type="button"
              disabled={shown === null}
              onClick={() => {
                loading.current++;
                setShown(null);
                setSourceId(null);
                setFraming(START);
              }}
              className={cn(SECONDARY_ACTION, "h-8 px-3 text-[13px] disabled:opacity-50")}
            >
              {copy.clear}
            </button>
          </div>
          {problem !== null && (
            <p role="alert" className="mt-2 font-label text-[12.5px] text-danger">
              {problem}
            </p>
          )}
        </div>

        <div className="flex min-h-0 flex-col">
          <p className={EYEBROW}>{copy.device}</p>
          <div role="group" aria-label={copy.device} className={cn(SEG, "mb-5 flex")}>
            {MOCKUP_IDS.map((id) => (
              <button
                key={id}
                type="button"
                data-mockup-device={id}
                aria-pressed={id === mockupId}
                onClick={() => {
                  setMockupId(id);
                  // Another screen shape: the media is framed afresh.
                  setFraming(START);
                }}
                className={cn(SEG_BUTTON, "flex-1")}
              >
                {copy.devices[id]}
              </button>
            ))}
          </div>
          <p className={EYEBROW}>{copy.fromMedia}</p>
          {media.length === 0 ? (
            <p className="font-label text-[12.5px] text-foreground-muted">{copy.noMedia}</p>
          ) : (
            // Fills the column down to Dal computer (owner 2026-12-11), as tall as the photo beside it allows.
            <div className="relative min-h-40 flex-1">
              <div role="group" aria-label={copy.fromMedia} className="absolute inset-0 grid auto-rows-max grid-cols-3 content-start gap-1.5 overflow-y-auto p-0.5">
                {media.map((file) => (
                  <button
                    key={file.id}
                    type="button"
                    draggable
                    data-mockup-file={file.id}
                    aria-label={fill(copy.place, { name: file.originalFileName })}
                    title={file.originalFileName}
                    onDragStart={(event) => {
                      event.dataTransfer.setData(ASSET_MIME, file.id);
                      event.dataTransfer.effectAllowed = "copy";
                    }}
                    onClick={() => showAsset(file)}
                    className="relative grid aspect-square cursor-grab place-items-center overflow-hidden rounded-md bg-surface-control text-foreground-muted shadow-control transition-transform duration-150 ease-out active:scale-[0.97] active:cursor-grabbing"
                  >
                    {file.thumbnailUrl !== null ? (
                      // A presigned GET of the thumbnail, as in the Media tab; no next/image.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={file.thumbnailUrl} alt="" draggable={false} className="pointer-events-none absolute inset-0 size-full object-cover" />
                    ) : file.kind === "video" ? (
                      <Film aria-hidden="true" className="size-4" />
                    ) : (
                      <ImageIcon aria-hidden="true" className="size-4" />
                    )}
                    {file.kind === "video" && file.thumbnailUrl !== null && (
                      <span aria-hidden="true" className="absolute bottom-1 left-1 rounded-[4px] bg-scrim/60 px-1 font-mono text-[10px] text-surface-inverse-foreground">
                        ▶
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          <p className={cn(EYEBROW, "mt-5")}>{copy.fromComputer}</p>
          <input
            ref={fileInput}
            type="file"
            accept="image/*,video/*"
            hidden
            onChange={(event) => {
              showLocal(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <button type="button" onClick={() => fileInput.current?.click()} className={cn(SECONDARY_ACTION, "h-8 w-full px-3 text-[13px]")}>
            <Upload aria-hidden="true" className="size-3.5" />
            {copy.chooseFile}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
