"use client";

import { Pencil, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import {
  PRIMARY_ACTION,
  PRIMARY_ACTION_INACTIVE,
  SECONDARY_ACTION,
} from "@/app/_components/button-styles";
import {
  CARD_LABEL,
  FIELD,
  FIELD_HINT,
  FIELD_LABEL,
  TEXTAREA,
} from "@/app/_components/field-styles";
import { Sheet } from "@/app/_components/sheet";
import type { ActionResult } from "@/app/_lib/action-result";
import { clientHref, editClientPanelHref } from "@/app/_lib/routes";
import {
  addClientSector,
  createClient,
  deleteClient,
  startClientIntro,
  updateClient,
} from "@/app/(tool)/clients/actions";
import { acceptFor } from "@/app/(wizard)/_lib/upload";
import { useAutosaveFields } from "@/app/(wizard)/_components/use-autosave-fields";
import { FieldCard } from "@/app/(wizard)/_components/field-card";
import { RequiredLabel } from "@/app/(wizard)/_components/required-label";
import type {
  Client,
  ClientDetail,
  ClientSector,
  ListedClientAsset,
} from "@/modules/case-study";
import { fill, it } from "@/shared/i18n/it";
import { cn } from "@/shared/utils";
import type { ClientLimits, ClientMaterialLimits } from "../_lib/client-limits";
import { ClientImageSlots, useClientImages } from "./client-image-slots";
import { charCount, ERROR } from "@/app/_components/results-fields";
import { DeleteClientButton } from "./delete-client-button";
import { checkNewSector, newSectorError } from "./new-sector";
import { IndustryPills } from "./industry-pills";
import {
  LogoStepFailed,
  logoFailureOf,
  useClientLogo,
  type LogoFailure,
} from "./use-client-logo";
import { clearPanelOpenedInApp, panelOpenedInApp } from "../_lib/panel-history";

const copy = it.clientPanel.details;

/** The fields saved on Aggiungi / Salva. */
type InfoKey = "name" | "industry" | "description" | "logo";

interface InfoFields {
  name: string;
  /** The sector's key; null until one is chosen. */
  industry: string | null;
  description: string;
}

/** How many live-region lines stay mounted. */
const ANNOUNCEMENTS_KEPT = 5;
/** The panel is for wide screens only, like the buttons that open it. */
const WIDE = "(min-width: 1024px)";

const sameInfo = (a: InfoFields | null, b: InfoFields) =>
  a !== null &&
  a.name === b.name &&
  a.description === b.description &&
  a.industry === b.industry;

function subscribeWide(onChange: () => void) {
  const query = window.matchMedia?.(WIDE);
  query?.addEventListener?.("change", onChange);
  return () => query?.removeEventListener?.("change", onChange);
}
const isWide = () => window.matchMedia?.(WIDE).matches ?? true;

export interface ClientPanelProps {
  /** The client being edited, or null to add one. */
  client: ClientDetail | null;
  /** The client's files, in position order (empty for a new client). */
  assets: readonly ListedClientAsset[];
  /** The client's non-deleted case history count, for **Elimina cliente**; null hides it. */
  caseCount: number | null;
  /** Every sector of the shared list, in display order (`listClientSectors`). */
  sectors: readonly ClientSector[];
  limits: ClientLimits;
  materialLimits: ClientMaterialLimits;
}

/**
 * The client side panel (owner's mock, 2026-10-21), replacing the client wizard: a
 * `Sheet` over the Clienti list (**Nuovo cliente**, `?nuovo=1`) or the client's page
 * (**Modifica cliente**, `?modifica=1`), with one form in two numbered cards:
 * 01 Dettagli (Nome, Settore, Descrizione) and 02 Logo e immagini (the logo tile and
 * the image slots). Contesto, Soluzione, Risultati and Testimonial are no longer asked
 * here (owner, 2026-12-09): they stay on the case's own Details step, and what a client
 * already holds is kept. Every field, the logo and `minImages` images are needed:
 * **Aggiungi** / **Salva** stays inactive until then, with the reason linked by
 * `aria-describedby`. Lengths are checked here first (inline error, no request).
 *
 * **Aggiungi**: `createClient` (the code is assigned), then the logo (presign → PUT
 * → confirm → `updateClient` links it), then the images that waited in the browser; then the client's page opens. If a step after the create
 * fails, the panel stays open as **Modifica cliente** for the new id (the URL names
 * it, so a reload resumes it), the error shows, and **Salva** retries only what is
 * left (a confirmed logo is re-linked, not uploaded again).
 *
 * On an existing client the logo and the images upload as soon as they are picked
 * (the logo is linked on **Salva**, which deletes the old one), a removed image goes
 * at once, and name, sector and description save on
 * **Salva**, which closes the panel on the client's page. **Annulla**, the × and Esc
 * close it, asking `wizard.unsavedConfirm` first when something is not saved. The logo and
 * `minImages` images are required at creation: if the client was created here but its logo or
 * images never landed, closing asks `clientPanel.discardIncomplete` and deletes that client, so
 * none is left without them (and so without the intro, which needs the images). Below
 * 1024 px the panel does not open (read-only there).
 *
 * Settore is one choice among the shared list's pills; the field under them adds a
 * sector to that list at once (`addClientSector`, also before the client exists) and
 * selects it, or selects the existing one with the same name.
 */
export function ClientPanel({
  client: initialClient,
  assets,
  caseCount,
  sectors,
  limits,
  materialLimits,
}: ClientPanelProps) {
  const router = useRouter();
  const wide = useSyncExternalStore(subscribeWide, isWide, () => false);
  const baseId = useId();
  const ids = {
    name: `${baseId}-name`,
    nameError: `${baseId}-name-error`,
    industryLabel: `${baseId}-industry-label`,
    industryError: `${baseId}-industry-error`,
    newSector: `${baseId}-new-sector`,
    newSectorError: `${baseId}-new-sector-error`,
    description: `${baseId}-description`,
    descriptionHint: `${baseId}-description-hint`,
    counter: `${baseId}-description-counter`,
    descriptionError: `${baseId}-description-error`,
    logoLabel: `${baseId}-logo-label`,
    logoHint: `${baseId}-logo-hint`,
    logoReplaceHint: `${baseId}-logo-replace-hint`,
    logoError: `${baseId}-logo-error`,
    reason: `${baseId}-reason`,
  };

  /** The client as last saved; null until Aggiungi has created it. Read synchronously by the autosave and uploads. */
  const clientRef = useRef<Client | null>(initialClient);
  const [client, setClient] = useState<Client | null>(initialClient);
  /** The info fields the server holds, so a save skips an unchanged update. */
  const savedInfo = useRef<InfoFields | null>(
    initialClient === null
      ? null
      : {
          name: initialClient.name,
          industry: initialClient.industry,
          description: initialClient.description ?? "",
        },
  );
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [closing, setClosing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<InfoKey, string>>>({});
  const [announcements, setAnnouncements] = useState<
    ReadonlyArray<{ id: number; text: string }>
  >([]);
  const nextAnnouncement = useRef(0);
  const unmounted = useRef(false);
  const firstPill = useRef<HTMLDivElement>(null);
  /** Opened by a link in the app (a pushed history entry): closing goes back instead of replacing. */
  const [openedInApp] = useState(panelOpenedInApp);
  /** The client was created by this panel: closing goes to its page, not back to the list. */
  const createdHere = useRef(false);
  /** Leaving the panel (closing, saved, or Back confirmed): history events are ours. */
  const leaving = useRef(false);
  /** A confirmed discard: the link guard stops asking. */
  const discarding = useRef(false);
  /** The panel's history entry, to restore when Back is cancelled. */
  const panelEntry = useRef<{ href: string; state: unknown } | null>(null);

  const [name, setName] = useState(initialClient?.name ?? "");
  const [industry, setIndustry] = useState<string | null>(
    initialClient?.industry ?? null,
  );
  /** The shared list as loaded, plus the sectors added from this panel. */
  const [options, setOptions] = useState<readonly ClientSector[]>(sectors);
  const [newSector, setNewSector] = useState("");
  const [sectorError, setSectorError] = useState<string | null>(null);
  const [addingSector, setAddingSector] = useState(false);
  /** The add field's text, read synchronously by the unsaved checks. */
  const newSectorRef = useRef("");
  /** Counts the person's pill picks, so a late add never overrides a newer one. */
  const picks = useRef(0);
  const [description, setDescription] = useState(
    initialClient?.description ?? "",
  );

  const logo = useClientLogo(
    limits,
    {
      logoId: initialClient?.logoId ?? null,
      logoUrl: initialClient?.logoUrl ?? null,
    },
    () => busy.current,
  );
  /** The running or finished upload of the picked logo, so a save waits for it instead of uploading again. */
  const logoJob = useRef<{ file: File; promise: Promise<string> } | null>(null);
  const images = useClientImages(
    materialLimits,
    assets,
    () => clientRef.current?.id ?? null,
    (text) => announce(text),
  );

  function announce(text: string) {
    if (unmounted.current) return;
    const line = { id: nextAnnouncement.current++, text };
    setAnnouncements((current) =>
      [...current, line].slice(-ANNOUNCEMENTS_KEPT),
    );
  }

  // No text autosaves here any more; the hook still stops a link clicked with unsaved changes.
  useAutosaveFields<never>({
    fields: [],
    initial: {},
    save: async () => true,
    tooLong: () => false,
    active: () => clientRef.current !== null && !discarding.current,
    hasOtherUnsaved: () =>
      logo.logo.kind === "new" ||
      images.hasLocal ||
      !sameInfo(savedInfo.current, currentInfo()) ||
      newSectorRef.current.trim() !== "",
    // A link inside the panel clicked with unsaved changes: leave only once confirmed.
    onUnsavedLink: (href) => {
      if (window.confirm(it.wizard.unsavedConfirm)) router.push(href);
    },
  });

  useEffect(() => {
    unmounted.current = false;
    clearPanelOpenedInApp();
    panelEntry.current = {
      href: window.location.href,
      state: window.history.state,
    };
    return () => {
      unmounted.current = true;
    };
  }, []);

  // Back (or Forward) away from the panel with unsaved entries asks first; cancelled, the
  // panel URL comes back and Next's own handler never runs (a capture listener runs first).
  const unsavedRef = useRef<() => boolean>(() => false);
  useEffect(() => {
    function onPopState(event: PopStateEvent) {
      const entry = panelEntry.current;
      if (
        leaving.current ||
        entry === null ||
        window.location.href === entry.href
      )
        return;
      if (!unsavedRef.current() || window.confirm(it.wizard.unsavedConfirm)) {
        discarding.current = true;
        leaving.current = true;
        return;
      }
      event.stopImmediatePropagation();
      window.history.pushState(entry.state, "", entry.href);
    }
    window.addEventListener("popstate", onPopState, true);
    return () => window.removeEventListener("popstate", onPopState, true);
  }, []);

  /** Presign → PUT → confirm the picked logo once; a second call for the same file waits for the first. */
  function uploadLogo(clientId: string): Promise<string> {
    const current = logo.logo;
    if (current.kind !== "new")
      return Promise.reject(new LogoStepFailed("fatal"));
    if (logoJob.current?.file === current.file) return logoJob.current.promise;
    const promise = logo.upload(clientId);
    logoJob.current = { file: current.file, promise };
    promise.catch(() => {
      if (logoJob.current?.promise === promise) logoJob.current = null;
    });
    return promise;
  }

  // On an existing client a picked logo uploads at once; Salva links it.
  const pickedLogo = logo.logo.kind === "new" ? logo.logo.file : null;
  useEffect(() => {
    const current = clientRef.current;
    if (pickedLogo === null || current === null) return;
    uploadLogo(current.id).catch((error: unknown) => {
      if (!unmounted.current && !busy.current)
        showLogoFailure(error instanceof LogoStepFailed ? error.kind : "retry");
    });
    // Only a new pick starts an upload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickedLogo]);

  function clearError(key: InfoKey) {
    setErrors((current) => {
      if (current[key] === undefined) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  function showErrors(next: Partial<Record<InfoKey, string>>) {
    // Commit aria-invalid and the messages before focus moves, so they are announced.
    flushSync(() => setErrors(next));
    const first = (["name", "industry", "description", "logo"] as const).find(
      (key) => next[key] !== undefined,
    );
    if (first === "industry")
      firstPill.current
        ?.querySelector<HTMLElement>('[role="radio"][tabindex="0"]')
        ?.focus();
    else if (first === "logo") logo.chooseRef.current?.focus();
    else if (first !== undefined)
      document
        .getElementById(first === "name" ? ids.name : ids.description)
        ?.focus();
  }

  function selectIndustry(key: string) {
    if (busy.current) return;
    clearError("industry");
    setIndustry(key);
  }

  /** A pill the person picked (click or arrow keys). */
  function pickIndustry(key: string) {
    if (busy.current) return;
    picks.current += 1;
    selectIndustry(key);
  }

  function changeNewSector(text: string) {
    newSectorRef.current = text;
    setNewSector(text);
  }

  /**
   * Adds the typed sector to the shared list and selects it; a sector with the same
   * name (case, accents and spaces aside) is selected instead. The field keeps the text
   * on an error, shown under it.
   */
  async function addSector() {
    if (busy.current || addingSector) return;
    const check = checkNewSector(newSector, options, limits);
    if (check.kind === "empty") return;
    if (check.kind === "length") {
      setSectorError(newSectorError("length", limits));
      return;
    }
    if (check.kind === "known") return chooseSector(check.sector, picks.current);
    const { label } = check;
    const picksBefore = picks.current;
    setAddingSector(true);
    setSectorError(null);
    try {
      const added = await addClientSector({ label });
      if (unmounted.current) return;
      if (!added.ok) {
        setSectorError(newSectorError(added.error.code, limits));
        return;
      }
      chooseSector(added.value, picksBefore);
    } catch {
      if (!unmounted.current) setSectorError(copy.sector.addFailed);
    } finally {
      if (!unmounted.current) setAddingSector(false);
    }
  }

  /**
   * Adds `sector`'s pill when it is new here and empties the field; selects it unless a
   * save is running or the person picked another pill since the add started (`picksBefore`).
   */
  function chooseSector(sector: ClientSector, picksBefore: number) {
    setOptions((current) =>
      current.some((option) => option.key === sector.key)
        ? current
        : [...current, sector],
    );
    changeNewSector("");
    setSectorError(null);
    if (busy.current || picks.current !== picksBefore) return;
    selectIndustry(sector.key);
    announce(fill(copy.sector.selected, { label: sector.label }));
  }

  /** Field errors from a refusal; true when the refusal was shown on a field. */
  function showRefusal(
    result: Extract<ActionResult<unknown>, { ok: false }>,
  ): boolean {
    const { code, fields = [] } = result.error;
    const next: Partial<Record<InfoKey, string>> = {};
    if (code === "CLIENT_NAME_TAKEN") next.name = it.clients.errors.nameTaken;
    else if (code === "CLIENT_CODE_EXHAUSTED")
      next.name = it.clients.errors.codeExhausted;
    else if (
      code === "INVALID_INPUT" &&
      fields.length === 1 &&
      fields[0] === "name"
    )
      next.name = it.clients.errors.nameRequired;
    else if (code === "CLIENT_LOGO_INVALID")
      next.logo = it.clients.errors.logoUnreadable;
    else if (code === "CLIENT_FIELD_INVALID") {
      if (fields.includes("industry")) next.industry = copy.errors.required;
      if (fields.includes("description"))
        next.description = copy.errors.required;
      if (fields.includes("logoId")) next.logo = copy.errors.required;
    } else if (
      code === "CLIENT_FIELD_TOO_LONG" &&
      fields.includes("description")
    ) {
      next.description = fill(it.clients.errors.fieldTooLong, {
        max: limits.descriptionMax,
      });
    }
    if (Object.keys(next).length === 0) return false;
    showErrors(next);
    return true;
  }

  function adopt(saved: Client, info: InfoFields) {
    clientRef.current = saved;
    savedInfo.current = info;
    if (!unmounted.current) setClient(saved);
  }

  const currentInfo = (): InfoFields => ({
    name: name.trim(),
    industry,
    description: description.trim(),
  });

  function showLogoFailure(kind: LogoFailure) {
    if (kind === "fatal") setFailed(true);
    else if (kind === "unsafe") logo.showError(it.clients.errors.logoUnsafe);
    else
      logo.showError(
        kind === "invalid"
          ? it.clients.errors.logoUnreadable
          : it.clients.errors.logoFailed,
      );
  }

  /**
   * Saves everything, in order: create (a new client), the logo and the info, then
   * the images waiting in the browser; then starts the intro's draft (Story
   * 3.11; its outcome never stops the save) and opens the client's page.
   * Stays with the errors shown when a step fails.
   */
  async function save() {
    if (busy.current || !ready || images.busy || addingSector) return;
    // A sector typed but not added would be lost: ask for Aggiungi first.
    if (newSectorRef.current.trim() !== "") {
      flushSync(() => setSectorError(copy.sector.pending));
      document.getElementById(ids.newSector)?.focus();
      return;
    }
    const info = currentInfo();
    const invalid: Partial<Record<InfoKey, string>> = {};
    if (info.name.length > limits.nameMax)
      invalid.name = fill(it.clients.errors.nameTooLong, {
        max: limits.nameMax,
      });
    if (charCount(info.description) > limits.descriptionMax) {
      invalid.description = fill(it.clients.errors.fieldTooLong, {
        max: limits.descriptionMax,
      });
    }
    if (Object.keys(invalid).length > 0) return showErrors(invalid);

    const adding = clientRef.current === null;
    busy.current = true;
    setPending(true);
    setFailed(false);
    setErrors({});
    let leavingPage = false;
    try {
      // 1. A new client: create it with its code. It is unfinished until the steps below land.
      let current = clientRef.current;
      if (current === null) {
        const created = await createClient(info);
        if (unmounted.current) return;
        if (!created.ok) {
          if (!showRefusal(created)) setFailed(true);
          return;
        }
        current = created.value;
        adopt(current, info);
        createdHere.current = true;
        // The URL names the client from now on, so a reload resumes it in the edit panel.
        window.history.replaceState(null, "", editClientPanelHref(current.id));
        panelEntry.current = {
          href: window.location.href,
          state: window.history.state,
        };
        // The list behind the panel shows the new client even if a later step fails.
        router.refresh();
      }

      // 2. The logo (a new pick) and the other info fields.
      if (logo.logo.kind === "new") {
        let logoId: string;
        try {
          logoId = await uploadLogo(current.id);
        } catch (error) {
          showLogoFailure(
            error instanceof LogoStepFailed ? error.kind : "retry",
          );
          return;
        }
        const linked = await updateClient({
          clientId: current.id,
          ...info,
          logoId,
        });
        if (!linked.ok) {
          if (!showRefusal(linked)) showLogoFailure(logoFailureOf(linked));
          return;
        }
        current = linked.value;
        adopt(current, info);
        logo.linked(logoId);
      } else if (!sameInfo(savedInfo.current, info)) {
        // No logo (a legacy client) is refused by the server as CLIENT_FIELD_INVALID on the logo.
        const updated = await updateClient({
          clientId: current.id,
          ...info,
          logoId: logo.logo.kind === "current" ? logo.logo.id : null,
        });
        if (!updated.ok) {
          if (!showRefusal(updated)) setFailed(true);
          return;
        }
        current = updated.value;
        adopt(current, info);
      }

      // 3. The images that waited in the browser (or failed before): each slot shows its own error.
      if (!(await images.uploadAll(current.id))) return;
      if (unmounted.current) return;

      // 4. The intro-and-outro draft (Story 3.11): the job runs in the background, but the
      // start is awaited so the page reads the intro already moved. The page opens whatever it
      // answers (fewer than 2 images, an intro already drafted, a failure).
      await startClientIntro({ clientId: current.id }).catch(() => undefined);
      if (unmounted.current) return;

      leavingPage = true;
      leaving.current = true;
      // Replace: the history entry named the panel (or, after a create, the new client's edit panel).
      router.replace(
        clientHref(current.id),
        adding ? undefined : { scroll: false },
      );
    } catch {
      setFailed(true);
    } finally {
      if (!leavingPage && !unmounted.current) {
        busy.current = false;
        setPending(false);
      }
    }
  }

  const missing: string[] = [
    ...(name.trim() === "" ? [copy.labels.name] : []),
    ...(industry === null ? [copy.labels.industries] : []),
    ...(description.trim() === "" ? [copy.labels.description] : []),
    ...(logo.logo.kind === "none" ? [copy.labels.logo] : []),
    ...(images.imageCount < materialLimits.minImages
      ? [copy.labels.images]
      : []),
  ];
  const ready = missing.length === 0;
  const inactive = !ready || pending || images.busy || addingSector;

  /** Whether closing now would lose something. */
  function unsaved(): boolean {
    if (clientRef.current === null) {
      return (
        name.trim() !== "" ||
        industry !== null ||
        newSectorRef.current.trim() !== "" ||
        description.trim() !== "" ||
        logo.logo.kind !== "none" ||
        images.slots.length > 0
      );
    }
    return (
      logo.logo.kind === "new" ||
      images.hasLocal ||
      !sameInfo(savedInfo.current, currentInfo()) ||
      newSectorRef.current.trim() !== ""
    );
  }

  unsavedRef.current = unsaved;

  function close() {
    if (busy.current || closing || leaving.current) return;
    const current = clientRef.current;
    // The logo and the images are required: a client created here whose logo or images never
    // landed (an upload or link failed) is not kept. Closing deletes it (soft, no cases yet) and
    // goes back to the list.
    const storedImages = images.slots.filter((slot) => slot.state === "stored" && slot.asset.kind === "image").length;
    if (createdHere.current && current !== null && (current.logoId === null || storedImages < materialLimits.minImages)) {
      if (!window.confirm(it.clientPanel.discardIncomplete)) return;
      discarding.current = true;
      leaving.current = true;
      setClosing(true);
      void deleteClient({ clientId: current.id, confirmName: current.name })
        .catch(() => undefined)
        .finally(() => router.replace("/clients", { scroll: false }));
      return;
    }
    if (unsaved() && !window.confirm(it.wizard.unsavedConfirm)) return;
    discarding.current = true;
    leaving.current = true;
    setClosing(true);
    // Opened by a link: go back to the entry it came from, so no duplicate is left behind.
    if (openedInApp && !createdHere.current) router.back();
    else
      router.replace(current === null ? "/clients" : clientHref(current.id), {
        scroll: false,
      });
  }

  const editing = client !== null;
  const descriptionCount = charCount(description.trim());
  const altName = name.trim() || client?.name || "";
  const describedBy = (...list: (string | false)[]) =>
    list.filter(Boolean).join(" ") || undefined;
  const logoError = errors.logo ?? logo.error;
  const disabled = pending;

  const footer = (
    <div className="flex flex-col gap-3">
      {ready ? null : (
        <p id={ids.reason} className="font-label text-xs text-foreground-muted">
          {fill(copy.nextReason, { fields: missing.join(copy.listSeparator) })}
        </p>
      )}
      {/* Always mounted, so screen readers announce the generic error when it appears. */}
      <p role="alert" className="font-body text-sm text-danger empty:hidden">
        {failed ? it.clients.errors.generic : null}
      </p>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={close} className={SECONDARY_ACTION}>
          {it.clientPanel.cancel}
        </button>
        <button
          type="button"
          aria-disabled={inactive || undefined}
          aria-describedby={ready ? undefined : ids.reason}
          aria-busy={pending || undefined}
          onClick={() => void save()}
          className={cn(
            PRIMARY_ACTION,
            PRIMARY_ACTION_INACTIVE,
            !ready && "cursor-not-allowed",
            "px-5",
          )}
        >
          {editing ? it.clientPanel.save : it.clientPanel.add}
        </button>
      </div>
    </div>
  );

  if (!wide) return null;

  return (
    <Sheet
      open={!closing}
      onClose={close}
      title={editing ? it.clientPanel.editTitle : it.clientPanel.addTitle}
      description={
        client === null
          ? it.clientPanel.addNote
          : fill(it.clientPanel.editNote, { code: client.code })
      }
      closeLabel={it.clientPanel.close}
      footer={footer}
      busy={pending}
    >
      <div className="flex flex-col gap-3">
        <FieldCard
          number={1}
          label={<SectionTitle>{it.clientPanel.sections.details}</SectionTitle>}
        >
          <div className="flex flex-col gap-2">
            <RequiredLabel>
              <label htmlFor={ids.name} className={FIELD_LABEL}>
                {copy.labels.name}
              </label>
            </RequiredLabel>
            <input
              id={ids.name}
              name="name"
              type="text"
              autoComplete="off"
              required
              data-autofocus
              aria-required="true"
              aria-invalid={errors.name !== undefined || undefined}
              aria-describedby={describedBy(
                errors.name !== undefined && ids.nameError,
              )}
              placeholder={copy.namePlaceholder}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                clearError("name");
              }}
              className={FIELD}
            />
            {errors.name === undefined ? null : (
              <p id={ids.nameError} className={ERROR}>
                {errors.name}
              </p>
            )}
          </div>

          <div className="mt-2 flex flex-col gap-2">
            <RequiredLabel>
              <span id={ids.industryLabel} className={FIELD_LABEL}>
                {copy.labels.industries}
              </span>
            </RequiredLabel>
            <div ref={firstPill}>
              <IndustryPills
                options={options}
                selected={industry}
                onSelect={pickIndustry}
                disabled={pending}
                labelledBy={ids.industryLabel}
                describedBy={describedBy(
                  errors.industry !== undefined && ids.industryError,
                )}
                invalid={errors.industry !== undefined}
              />
            </div>
            {errors.industry === undefined ? null : (
              <p id={ids.industryError} className={ERROR}>
                {errors.industry}
              </p>
            )}
            <div className="flex items-center gap-2">
              <input
                id={ids.newSector}
                name="newSector"
                type="text"
                autoComplete="off"
                aria-label={copy.sector.newName}
                aria-invalid={sectorError !== null || undefined}
                aria-describedby={describedBy(
                  sectorError !== null && ids.newSectorError,
                )}
                placeholder={copy.sector.placeholder}
                value={newSector}
                onChange={(event) => {
                  changeNewSector(event.target.value);
                  setSectorError(null);
                }}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" || event.nativeEvent.isComposing)
                    return;
                  event.preventDefault();
                  void addSector();
                }}
                className={cn(FIELD, "min-w-0 flex-1")}
              />
              <button
                type="button"
                aria-label={copy.sector.addName}
                aria-disabled={
                  newSector.trim() === "" ||
                  addingSector ||
                  disabled ||
                  undefined
                }
                aria-busy={addingSector || undefined}
                onClick={() => void addSector()}
                className={cn(
                  SECONDARY_ACTION,
                  "shrink-0 aria-disabled:cursor-not-allowed aria-disabled:text-foreground-muted",
                )}
              >
                {copy.sector.add}
              </button>
            </div>
            {sectorError === null ? null : (
              <p id={ids.newSectorError} className={ERROR}>
                {sectorError}
              </p>
            )}
          </div>

          <div className="mt-2 flex flex-col gap-2">
            <div className="flex items-baseline">
              <RequiredLabel>
                <label htmlFor={ids.description} className={FIELD_LABEL}>
                  {copy.labels.description}
                </label>
              </RequiredLabel>
              <p
                id={ids.counter}
                aria-live="polite"
                className={cn(
                  "ml-auto font-mono text-xs tabular-nums",
                  descriptionCount > limits.descriptionMax
                    ? "text-danger"
                    : "text-foreground-muted",
                )}
              >
                {fill(copy.counter, {
                  n: descriptionCount,
                  max: limits.descriptionMax,
                })}
              </p>
            </div>
            <textarea
              id={ids.description}
              name="description"
              rows={4}
              required
              aria-required="true"
              aria-invalid={errors.description !== undefined || undefined}
              aria-describedby={describedBy(
                ids.descriptionHint,
                ids.counter,
                errors.description !== undefined && ids.descriptionError,
              )}
              value={description}
              onChange={(event) => {
                setDescription(event.target.value);
                clearError("description");
              }}
              className={TEXTAREA}
            />
            <p id={ids.descriptionHint} className={FIELD_HINT}>
              {copy.descriptionHint}
            </p>
            {errors.description === undefined ? null : (
              <p id={ids.descriptionError} className={ERROR}>
                {errors.description}
              </p>
            )}
          </div>
        </FieldCard>

        <FieldCard
          number={2}
          label={<SectionTitle>{it.clientPanel.sections.media}</SectionTitle>}
        >
          <div
            role="group"
            aria-labelledby={ids.logoLabel}
            className="flex flex-col gap-2"
          >
            <RequiredLabel>
              <span id={ids.logoLabel} className={FIELD_LABEL}>
                {copy.labels.logo}
              </span>
            </RequiredLabel>
            {/* The same grid and tile as Immagini: one tile, + Aggiungi until a logo is picked. */}
            <div className="grid grid-cols-3 gap-2">
              <button
                ref={logo.chooseRef}
                type="button"
                onClick={logo.choose}
                aria-label={
                  logo.logo.kind === "none" ? copy.logoChoose : copy.logoReplace
                }
                aria-disabled={disabled || undefined}
                aria-describedby={describedBy(
                  ids.logoHint,
                  ids.logoReplaceHint,
                  logoError !== null && ids.logoError,
                )}
                className={cn(
                  "group relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-lg transition-colors duration-150",
                  logo.previewUrl === null
                    ? "flex-col gap-1 border border-dashed border-border-strong font-label text-xs font-medium text-foreground-muted hover:bg-surface-hover hover:text-foreground"
                    : "bg-logo-tile p-3 shadow-card",
                )}
              >
                {logo.previewUrl === null ? (
                  <>
                    <Plus aria-hidden="true" className="size-4" />
                    {it.clientPanel.images.add}
                  </>
                ) : (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={logo.previewUrl}
                      alt={fill(copy.logoAlt, { name: altName })}
                      className="max-h-full max-w-full object-contain"
                    />
                    <span
                      aria-hidden="true"
                      className="absolute top-1.5 right-1.5 flex size-6 items-center justify-center rounded-full bg-surface-raised text-foreground shadow-control transition-colors duration-150 group-hover:bg-surface-hover"
                    >
                      <Pencil className="size-3.5" />
                    </span>
                  </>
                )}
              </button>
            </div>
            <input
              ref={logo.inputRef}
              type="file"
              accept={acceptFor(limits.logoTypes)}
              tabIndex={-1}
              // Reached through the logo tile only: one control, one name.
              aria-hidden="true"
              onChange={(event) => {
                clearError("logo");
                void logo.onPick(event);
              }}
              className="sr-only"
            />
            <p id={ids.logoHint} className={FIELD_HINT}>
              {fill(copy.logoHint, {
                size: Math.round(limits.logoMaxBytes / (1024 * 1024)),
                px: limits.logoMinShortSide,
              })}
            </p>
            <p id={ids.logoReplaceHint} className={FIELD_HINT}>
              {copy.logoReplaceHint}
            </p>
            {logoError === null ? null : (
              <p id={ids.logoError} className={ERROR}>
                {logoError}
              </p>
            )}
          </div>
          <div className="mt-2">
            <ClientImageSlots
              images={images}
              limits={materialLimits}
              disabled={disabled}
            />
          </div>
        </FieldCard>

      </div>

      <div
        role="status"
        aria-live="polite"
        aria-relevant="additions"
        className="sr-only"
      >
        {announcements.map((line) => (
          <p key={line.id}>{line.text}</p>
        ))}
      </div>

      {client !== null && caseCount !== null && (
        <DeleteClientButton
          clientId={client.id}
          name={client.name}
          caseCount={caseCount}
        />
      )}
    </Sheet>
  );
}

/** A card's section title ("01 — DETTAGLI"), a heading inside the panel. */
function SectionTitle({ children }: { children: ReactNode }) {
  return <h3 className={CARD_LABEL}>{children}</h3>;
}
