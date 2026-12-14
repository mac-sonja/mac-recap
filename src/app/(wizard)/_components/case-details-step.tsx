"use client";

import { Minus, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import {
  createCaseStudy,
  saveCaseResults,
  saveCaseTestimonial,
  saveDetailsField,
  updateCaseStudyDetails,
} from "@/app/(tool)/case-studies/actions";
import { PRESSABLE, PRIMARY_ACTION, PRIMARY_ACTION_INACTIVE } from "@/app/_components/button-styles";
import { CARD_LABEL, FIELD, FIELD_HINT, FIELD_LABEL, STEP_HEADING, TEXTAREA } from "@/app/_components/field-styles";
import {
  emptyStoryInputs,
  isAuthorOnly,
  isHalfRow,
  isOver,
  resultRowsOf,
  ResultsFields,
  rowsToSend,
  savedRowsOf,
  testimonialToSend,
  type IncompleteKey,
  type ResultRow,
  type SavedResult,
  type StoryInputs,
  type StoryLimits,
  type Testimonial,
} from "@/app/_components/results-fields";
import type { ActionResult } from "@/app/_lib/action-result";
import { wizardHref } from "@/app/_lib/routes";
import type { BusinessLine, ClientRef, Locale } from "@/modules/case-study";
import type { DetailsForm, FormField } from "@/modules/material";
import { fill, it } from "@/shared/i18n/it";
import { cn } from "@/shared/utils";
import { BusinessLinePills } from "./business-line-pills";
import { ClientCombobox } from "./client-combobox";
import { FieldCard } from "./field-card";
import { RequiredLabel } from "./required-label";
import { useAutosaveFields } from "./use-autosave-fields";
import { WizardFooter } from "./wizard-frame";
import { useLiveWizardTitle } from "./wizard-title";

const copy = it.wizard.details;

/** The details-form texts asked in a text area (the material module's index is server-only). */
const TEXT_FIELDS = ["context", "solution"] as const satisfies readonly FormField[];

/** The case history's title (owner, 2026-12-11): a required line, first under "Raccontaci il progetto". */
const TITLE_FIELD: FormField & "title" = "title";
/** The title and the text areas: the form's own texts, each saved with `saveDetailsField`. */
const FORM_TEXTS: readonly FormField[] = [TITLE_FIELD, ...TEXT_FIELDS];
/** As `MAX_TITLE_CHARS` (material module) and `context_form_title_check`. */
export const TITLE_MAX = 120;

/**
 * What the step autosaves: the two texts, then Risultati and Testimonial (Story 2.21),
 * each held as the JSON of what would be sent (`rowsToSend`, one entry per row;
 * `testimonialToSend`), so a half row, a part over its limit or a lone author changes
 * nothing and keeps what the server holds, as in the client panel.
 */
type StoryField = FormField | "results" | "testimonial";

/** The title's card number: cards 01–03 (Dettagli, Cliente, Servizi) come before it. */
const TITLE_CARD = 4;
/** Contesto's card number, after the title. */
const FIRST_TEXT_CARD = TITLE_CARD + 1;
const STORY_FIELDS = [TITLE_FIELD, ...TEXT_FIELDS, "results", "testimonial"] as const satisfies readonly StoryField[];

/**
 * The required fields, in page order: the info saved on **Avanti** (named as the server's
 * `INVALID_INPUT` names them), then the title, which autosaves with the texts.
 */
type Field = "name" | "clientId" | "year" | "businessLines" | "title";
type FieldErrors = Partial<Record<Field, string>>;
const FIELDS: readonly Field[] = ["name", "clientId", "year", "businessLines", "title"];
/** The info fields: what the server's `INVALID_INPUT` on a create or update can name. */
const INFO_FIELDS: readonly Field[] = ["name", "clientId", "year", "businessLines"];

/**
 * A new case's narrative language. The Lingua field is gone (Story 2.18): multilingual
 * will create a case in both languages at once (owner, 2026-10-20).
 */
const NEW_CASE_LOCALE: Locale = "it";

/** How long typing in Nome pauses before the large title follows it. */
export const TITLE_DEBOUNCE_MS = 300;

/** How many live-region lines stay mounted. */
const ANNOUNCEMENTS_KEPT = 5;

const INPUT = FIELD;
const TEXT_INPUT = TEXTAREA;

/** Characters as the server counts them: code points, so an emoji is one. */
const codePoints = (text: string) => [...text].length;

/** The info fields as the server holds them (what **Avanti** saves on an existing case). */
interface Info {
  name: string;
  clientId: string;
  year: number;
  locale: Locale;
  businessLines: readonly BusinessLine[];
}

const sameInfo = (a: Info | null, b: Info) =>
  a !== null &&
  a.name === b.name &&
  a.clientId === b.clientId &&
  a.year === b.year &&
  a.locale === b.locale &&
  a.businessLines.join() === b.businessLines.join();

/** The case being edited, as the page loaded it. */
export interface CaseDetailsCase {
  id: string;
  /** The readable code, shown in the top bar; a year change gives the draft a new one. */
  code: string;
  name: string;
  year: number;
  locale: Locale;
  /** Null for a case created before Story 2.17: **Avanti** then needs one. */
  businessLines: readonly BusinessLine[];
  client: ClientRef;
}

export interface CaseDetailsStepProps {
  /** The draft being edited, or null for a new case. */
  caseStudy: CaseDetailsCase | null;
  /** A new case: every client, sorted by name (`case-study.listClients`). Empty: the field gives way to a note. */
  clients: readonly ClientRef[];
  /** A client to preselect (`?clientId=` from a client's page); the page passes it only when it is in `clients`. */
  initialClientId?: string;
  /** A new case's prefilled year: the current year in Europe/Rome. */
  defaultYear: number;
  /** Accepted years (`YEAR_MIN`, `YEAR_MAX` from the case-study module). */
  yearMin: number;
  yearMax: number;
  /** `BUSINESS_LINES`, in display order. */
  businessLines: readonly BusinessLine[];
  /** The saved details form (`getDetailsForm`); all `""` for a new case. */
  initialDetails: DetailsForm;
  /** `MAX_FORM_FIELD_CHARS`, counted in code points like the server. */
  maxChars: number;
  /** Risultati and Testimonial limits: the client's (`CLIENT_RESULT_*`, `CLIENT_TESTIMONIAL_*`). */
  storyLimits: StoryLimits;
}

/** "Nessun cliente. Aggiungilo nella pagina Clienti.", with "pagina Clienti" a link to the Clients page. */
function noClientsNote() {
  const [before, after = ""] = it.wizard.noClients.split("{link}");
  return (
    <>
      {before}
      <Link href="/clients" className="text-foreground underline underline-offset-2 hover:text-foreground-strong">
        {it.wizard.noClientsLink}
      </Link>
      {after}
    </>
  );
}

/**
 * Case wizard step 1, Dettagli (Story 2.17; it replaces step 0 and the old step 2):
 * Nome, Cliente (a search box over the existing clients, `ClientCombobox`; fixed once
 * the case exists, since its code depends on it), Anno, Business
 * line (single-select pills) and the optional Contesto, Soluzione, Risultati and
 * Testimonial (cards 04–07; Story 2.21: the client panel's fields, limits and messages); the four
 * required ones carry a "*" marker, explained by a legend at the top. There
 * is no Lingua field (Story 2.18): a new case is created in Italian and a draft keeps
 * its stored language. The large title and the browser tab follow Nome, on blur or
 * after a 300 ms pause (`useLiveWizardTitle`). **Avanti** is inactive
 * until Nome, Cliente, Anno and Business line are set, with the reason linked by
 * `aria-describedby`; pressing it then names each missing field and sends nothing.
 *
 * **Avanti** on a new case: `createCaseStudy` once (not idempotent: busy until the
 * request ends), then the URL names the case (`replaceState`), then the texts, results and
 * testimonial are saved, then step 3 opens. A half result row, an author without a quote
 * or a part over its limit stops **Avanti** at that field, as in the client panel. If a
 * save fails, the case stays, the field shows its error, and **Avanti** retries only the
 * unsaved texts, results and testimonial (never the create). On an existing draft they
 * autosave (`useAutosaveFields`, 800 ms and on blur), and name, year and business
 * line save on **Avanti** (the stored language is sent back unchanged) (`updateCaseStudyDetails`, only when changed; a
 * year change renumbers the draft, and the next page load shows its new code); a
 * link clicked with unsaved changes saves them first and stays when a save fails.
 * When those changes can't be saved (a required field is missing), the link asks
 * "Le informazioni inserite non sono ancora salvate. Uscire comunque?" and, if
 * confirmed, leaves without them (the texts still flush). Before a new case exists,
 * nothing autosaves: a same-origin link asks the same, and a reload or tab close
 * gets the browser's leave prompt, once anything has been entered.
 */
export function CaseDetailsStep({
  caseStudy,
  clients,
  initialClientId,
  defaultYear,
  yearMin,
  yearMax,
  businessLines: businessLineOptions,
  initialDetails,
  maxChars,
  storyLimits,
}: CaseDetailsStepProps) {
  const router = useRouter();
  const baseId = useId();
  const ids = {
    name: `${baseId}-name`,
    clientId: `${baseId}-client`,
    year: `${baseId}-year`,
    businessLines: `${baseId}-business-lines`,
    title: `${baseId}-title`,
    noClients: `${baseId}-no-clients`,
    reason: `${baseId}-reason`,
  };
  const errorId = (field: Field) => `${ids[field]}-error`;

  /** The case's code as last saved (a year change renumbers a draft). */
  const code = useRef(caseStudy?.code ?? "");
  /** The case's id once it exists; read synchronously by the autosave. */
  const caseRef = useRef<string | null>(caseStudy?.id ?? null);
  const [, setCaseId] = useState<string | null>(caseStudy?.id ?? null);
  /** The info fields the server holds, so **Avanti** skips an unchanged save. */
  const savedInfo = useRef<Info | null>(
    caseStudy === null
      ? null
      : { name: caseStudy.name, clientId: caseStudy.client.id, year: caseStudy.year, locale: caseStudy.locale, businessLines: caseStudy.businessLines },
  );
  const busy = useRef(false);
  const unmounted = useRef(false);
  const pillsRef = useRef<HTMLDivElement>(null);
  const textareas = useRef<Partial<Record<FormField, HTMLInputElement | HTMLTextAreaElement | null>>>({});
  const storyInputs = useRef<StoryInputs>(emptyStoryInputs());
  const nextAnnouncement = useRef(0);

  const [name, setName] = useState(caseStudy?.name ?? "");
  const [clientId, setClientId] = useState(
    caseStudy?.client.id ??
      (initialClientId !== undefined && clients.some((client) => client.id === initialClientId) ? initialClientId : ""),
  );
  const [year, setYear] = useState(String(caseStudy?.year ?? defaultYear));
  // Not editable (Story 2.18): sent back as stored, so a save never changes it.
  const locale: Locale = caseStudy?.locale ?? NEW_CASE_LOCALE;
  const [businessLines, setBusinessLines] = useState<readonly BusinessLine[]>(caseStudy?.businessLines ?? []);
  /** The name the large title shows: follows Nome on blur, or once typing pauses. */
  const [titleName, setTitleName] = useState(name.trim());
  useLiveWizardTitle(titleName);
  useEffect(() => {
    const timer = setTimeout(() => setTitleName(name.trim()), TITLE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [name]);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failed, setFailed] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [announcements, setAnnouncements] = useState<ReadonlyArray<{ id: number; text: string }>>([]);

  // Risultati and Testimonial as typed; the autosave holds what would be saved of them.
  const [rows, setRows] = useState<ResultRow[]>(() => resultRowsOf(initialDetails.results));
  const rowsRef = useRef(rows);
  const [quote, setQuote] = useState(initialDetails.testimonialQuote);
  const [author, setAuthor] = useState(initialDetails.testimonialAuthor);
  const testimonialRef = useRef<Testimonial>({ quote: initialDetails.testimonialQuote, author: initialDetails.testimonialAuthor });
  /** What the server holds, per row and for the testimonial: kept for a row or part that can't be sent yet. */
  const savedRows = useRef(savedRowsOf(initialDetails.results));
  const savedTestimonial = useRef<Testimonial>({ quote: initialDetails.testimonialQuote, author: initialDetails.testimonialAuthor });
  const resultsKey = (next: readonly ResultRow[]) => JSON.stringify(rowsToSend(next, savedRows.current, storyLimits));
  const testimonialKey = (next: Testimonial) =>
    JSON.stringify(testimonialToSend(next.quote, next.author, savedTestimonial.current, storyLimits));
  /** The incomplete-entry messages shown: after focus leaves the row (or testimonial) or Avanti is pressed. */
  const [revealed, setRevealed] = useState<ReadonlySet<IncompleteKey>>(() => new Set());

  /** A half row or a lone author: it is not saved. */
  function firstIncomplete(): IncompleteKey | undefined {
    const row = rowsRef.current.findIndex(isHalfRow);
    if (row !== -1) return `row-${row}`;
    const { quote: typedQuote, author: typedAuthor } = testimonialRef.current;
    return isAuthorOnly(typedQuote, typedAuthor) ? "testimonial" : undefined;
  }

  /** A results or testimonial part over its limit (it is never sent): its input. */
  function storyOverLong(): HTMLElement | null | undefined {
    for (const [index, row] of rowsRef.current.entries()) {
      const inputs = storyInputs.current.rows[index];
      if (isOver(row.label, storyLimits.resultLabelMax)) return inputs?.label;
      if (isOver(row.value, storyLimits.resultValueMax)) return inputs?.value;
    }
    const { quote: typedQuote, author: typedAuthor } = testimonialRef.current;
    if (isOver(typedQuote, storyLimits.testimonialQuoteMax)) return storyInputs.current.quote;
    if (isOver(typedAuthor, storyLimits.testimonialAuthorMax)) return storyInputs.current.author;
    return undefined;
  }

  const storyLabel = (field: StoryField) =>
    field === "results"
      ? it.story.results.title
      : field === "testimonial"
        ? it.story.testimonial.title
        : field === TITLE_FIELD
          ? it.wizard.fields.title
          : copy.labels[field];

  useEffect(() => {
    unmounted.current = false;
    return () => {
      unmounted.current = true;
    };
  }, []);

  // The client can change while the case is a draft (owner, 2026-10-21); without the list, its own client is the one option.
  const clientOptions = clients.length > 0 || caseStudy === null ? clients : [caseStudy.client];
  const hasClients = clientOptions.length > 0;
  const tooLong = (text: string) => codePoints(text) > maxChars;
  const titleTooLong = (text: string) => codePoints(text) > TITLE_MAX;
  const fieldTooLong = (field: FormField, text: string) => (field === TITLE_FIELD ? titleTooLong(text) : tooLong(text));
  const limitMessage = fill(copy.errors.tooLong, { max: maxChars.toLocaleString("it-IT") });

  function announce(text: string) {
    if (unmounted.current) return;
    const line = { id: nextAnnouncement.current++, text };
    setAnnouncements((current) => [...current, line].slice(-ANNOUNCEMENTS_KEPT));
  }

  const parsedYear = () => (/^\d+$/.test(year.trim()) ? Number(year.trim()) : Number.NaN);
  const currentInfo = (): Info => ({ name: name.trim(), clientId, year: parsedYear(), locale, businessLines });
  const yearValid = (value: number) => Number.isInteger(value) && value >= yearMin && value <= yearMax;
  // − / + on Anno: from the typed year, or the default one when the field is empty or not a year.
  const stepBase = () => (Number.isInteger(parsedYear()) ? parsedYear() : defaultYear);
  const stepYear = (delta: 1 | -1) => {
    setYear(String(Math.min(yearMax, Math.max(yearMin, stepBase() + delta))));
    clearError("year");
  };
  const initialClient = useRef(clientId);

  /** A new case with something entered: leaving would lose it (nothing autosaves before the case exists). */
  const hasUnsavedNewCase = () =>
    caseRef.current === null &&
    (name.trim() !== "" ||
      businessLines.length > 0 ||
      clientId !== initialClient.current ||
      year !== String(defaultYear) ||
      FORM_TEXTS.some((field) => texts.current()[field] !== "") ||
      rowsRef.current.some((row) => row.label.trim() !== "" || row.value.trim() !== "") ||
      testimonialRef.current.quote.trim() !== "" ||
      testimonialRef.current.author.trim() !== "");
  const unsavedNewCaseRef = useRef(hasUnsavedNewCase);
  useEffect(() => {
    unsavedNewCaseRef.current = hasUnsavedNewCase;
  });

  // Before the case exists, a same-origin link or a reload with something entered asks first.
  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.("a[href]");
      if (!(anchor instanceof HTMLAnchorElement) || (anchor.target !== "" && anchor.target !== "_self")) return;
      if (anchor.origin !== window.location.origin || anchor.hasAttribute("download")) return;
      if (!unsavedNewCaseRef.current()) return;
      if (window.confirm(it.wizard.unsavedConfirm)) return;
      event.preventDefault();
      event.stopPropagation();
    }
    function onBeforeUnload(event: BeforeUnloadEvent) {
      if (!unsavedNewCaseRef.current()) return;
      event.preventDefault();
      // Older browsers need a value; they show their own text.
      event.returnValue = "";
    }
    document.addEventListener("click", onClick, true);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, []);

  const texts = useAutosaveFields<StoryField>({
    fields: STORY_FIELDS,
    initial: {
      title: initialDetails.title,
      context: initialDetails.context,
      solution: initialDetails.solution,
      results: resultsKey(rows),
      testimonial: testimonialKey(testimonialRef.current),
    },
    save: async (field, text) => {
      const id = caseRef.current;
      if (id === null) return false;
      if (field === "results") {
        const perRow = JSON.parse(text) as (SavedResult | null)[];
        const results = perRow.filter((row) => row !== null);
        const saved = (await saveCaseResults({ caseId: id, results })).ok;
        if (saved) savedRows.current = perRow;
        return saved;
      }
      if (field === "testimonial") {
        const next = JSON.parse(text) as Testimonial;
        const saved = (await saveCaseTestimonial({ caseId: id, ...next })).ok;
        if (saved) savedTestimonial.current = next;
        return saved;
      }
      return (await saveDetailsField({ caseId: id, field, text })).ok;
    },
    // The results and testimonial never hold an over-long part (`rowsToSend`, `testimonialToSend`).
    tooLong: (text, field) => field !== "results" && field !== "testimonial" && fieldTooLong(field, text),
    active: () => caseRef.current !== null,
    onSaveFailed: (field) => announce(fill(copy.announceError, { field: storyLabel(field), message: copy.errors.saveFailed })),
    // Name, year or business line not saved yet also hold a link back; so does a half row,
    // a lone author or a part over its limit, which never saves.
    hasOtherUnsaved: () =>
      !sameInfo(savedInfo.current, currentInfo()) || firstIncomplete() !== undefined || storyOverLong() !== undefined,
    onUnsavedLink: (href) => void saveAndGo(href, { requireReady: false }),
  });

  const messageFor: Record<Field, string> = {
    name: it.wizard.errors.name,
    clientId: it.wizard.errors.client,
    year: fill(it.wizard.errors.year, { min: yearMin, max: yearMax }),
    businessLines: it.wizard.errors.businessLine,
    title: it.wizard.errors.title,
  };

  function show(next: FieldErrors) {
    // Commit the messages (aria-invalid, aria-describedby) before focus moves, so they are announced.
    flushSync(() => setErrors(next));
    const first = FIELDS.find((field) => next[field] !== undefined);
    if (first === "businessLines") pillsRef.current?.querySelector<HTMLElement>("button")?.focus();
    else if (first !== undefined) document.getElementById(ids[first])?.focus();
  }

  function clearError(field: Field) {
    setErrors((current) => {
      if (current[field] === undefined) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  function reveal(key: IncompleteKey) {
    setRevealed((current) => (current.has(key) ? current : new Set(current).add(key)));
  }

  function conceal(key: IncompleteKey) {
    setRevealed((current) => {
      if (!current.has(key)) return current;
      const next = new Set(current);
      next.delete(key);
      return next;
    });
  }

  function changeRow(index: number, part: keyof ResultRow, text: string) {
    rowsRef.current = rowsRef.current.map((row, at) => (at === index ? { ...row, [part]: text } : row));
    setRows(rowsRef.current);
    // Complete or emptied: its message waits for focus to leave it again.
    if (!isHalfRow(rowsRef.current[index])) conceal(`row-${index}`);
    texts.change("results", resultsKey(rowsRef.current));
  }

  function changeTestimonial(next: Testimonial) {
    testimonialRef.current = next;
    setQuote(next.quote);
    setAuthor(next.author);
    if (!isAuthorOnly(next.quote, next.author)) conceal("testimonial");
    texts.change("testimonial", testimonialKey(next));
  }

  /** Shows the first half row or lone author and focuses its empty part; true when there was one. */
  function stopAtIncomplete(): boolean {
    const key = firstIncomplete();
    if (key === undefined) return false;
    flushSync(() => reveal(key));
    if (key === "testimonial") {
      storyInputs.current.quote?.focus();
    } else {
      const index = Number(key.slice("row-".length));
      const inputs = storyInputs.current.rows[index];
      (rowsRef.current[index]?.label.trim() === "" ? inputs?.label : inputs?.value)?.focus();
    }
    return true;
  }

  /** Focuses the first field whose save failed. */
  function focusUnsaved() {
    const unsaved = texts.firstUnsaved();
    if (unsaved === "results") {
      // The first row with something typed (the save sends every filled row).
      const index = Math.max(
        0,
        rowsRef.current.findIndex((row) => row.label.trim() !== "" || row.value.trim() !== ""),
      );
      storyInputs.current.rows[index]?.label?.focus();
    } else if (unsaved === "testimonial") storyInputs.current.quote?.focus();
    else if (unsaved !== undefined) textareas.current[unsaved]?.focus();
  }

  /** The fields **Avanti** needs that are still empty. */
  function missingFields(): FieldErrors {
    const missing: FieldErrors = {};
    if (name.trim() === "") missing.name = messageFor.name;
    // With no clients there is no field to name: the note already says why.
    if (clientId === "" && hasClients) missing.clientId = messageFor.clientId;
    if (year.trim() === "") missing.year = messageFor.year;
    if (businessLines.length === 0) missing.businessLines = messageFor.businessLines;
    if (texts.current()[TITLE_FIELD].trim() === "") missing.title = messageFor.title;
    return missing;
  }

  /** Field messages for an `INVALID_INPUT`; true when every named field is on the form. */
  function showInvalid(result: Extract<ActionResult<unknown>, { ok: false }>): boolean {
    const fields = result.error.code === "INVALID_INPUT" ? (result.error.fields ?? []) : [];
    const known = fields.filter((field): field is Field => (INFO_FIELDS as readonly string[]).includes(field));
    if (known.length > 0) show(Object.fromEntries(known.map((field) => [field, messageFor[field]])));
    return known.length > 0 && known.length === fields.length;
  }

  /**
   * Saves everything (create on a new case, else the changed info fields, then the
   * texts) and goes to `href`; stays with the errors shown when a step fails.
   * **Avanti** needs every required field (`requireReady`); a link clicked on an
   * existing case saves what it can and lets the server name what is missing.
   */
  async function saveAndGo(href: string | ((id: string) => string), { requireReady }: { requireReady: boolean }) {
    if (busy.current) return;
    const info = currentInfo();
    // A link on an existing case whose info edits can't be saved (a required field is
    // missing or the year is out of range): ask, then leave without them (texts still flush).
    let discardInfo = false;
    if (!requireReady && caseRef.current !== null && !sameInfo(savedInfo.current, info)) {
      // The title autosaves on its own: only the info fields decide whether the info can be saved.
      const cannotSave = INFO_FIELDS.some((field) => missingFields()[field] !== undefined) || !yearValid(info.year);
      if (cannotSave) {
        if (!window.confirm(it.wizard.unsavedConfirm)) return;
        discardInfo = true;
      }
    }
    if (requireReady) {
      const missing = missingFields();
      if (Object.keys(missing).length > 0 || !hasClients) {
        setFailed(null);
        show(missing);
        return;
      }
    }
    if (!discardInfo && !yearValid(info.year)) {
      setFailed(null);
      show({ year: messageFor.year });
      return;
    }
    const overLong = FORM_TEXTS.find((field) => fieldTooLong(field, texts.current()[field]));
    if (overLong !== undefined) {
      textareas.current[overLong]?.focus();
      return;
    }
    // Risultati and Testimonial are optional, but a half entry or a part over its limit is
    // never saved: **Avanti** stops there; a link asks, then leaves without it.
    if (requireReady) {
      const storyOver = storyOverLong();
      if (storyOver !== undefined) {
        storyOver?.focus();
        return;
      }
      if (stopAtIncomplete()) return;
    } else if (!discardInfo && (storyOverLong() !== undefined || firstIncomplete() !== undefined)) {
      if (!window.confirm(it.wizard.unsavedConfirm)) return;
    }

    busy.current = true;
    setPending(true);
    setFailed(null);
    setErrors({});
    let leaving = false;
    let renumbered = false;
    const creating = caseRef.current === null;
    try {
      let id = caseRef.current;
      if (id === null) {
        // 1. A new case: create it with its code and business line.
        if (info.businessLines.length === 0) return;
        const created = await createCaseStudy({ ...info, clientId });
        // Left meanwhile: the URL now belongs to another page.
        if (unmounted.current) return;
        if (!created.ok) {
          if (created.error.code === "CLIENT_NOT_FOUND") {
            // A stale list: retrying the same pick fails again, so say so on the field.
            show({ clientId: it.wizard.errors.clientNotFound });
            return;
          }
          if (!showInvalid(created)) setFailed(it.wizard.errors.generic);
          return;
        }
        id = created.value.id;
        caseRef.current = id;
        savedInfo.current = info;
        setCaseId(id);
        // The URL names the case from now on, so a reload resumes it instead of creating another.
        window.history.replaceState(null, "", wizardHref(id, 1));
      } else if (!discardInfo && !sameInfo(savedInfo.current, info)) {
        // 1. An existing case: save the changed info fields.
        const updated = await updateCaseStudyDetails({ caseId: id, ...info });
        if (unmounted.current) return;
        if (!updated.ok) {
          if (updated.error.code === "NOT_FOUND" || updated.error.code === "STALE_STATUS") setFailed(it.wizard.errors.notDraft);
          // A stale list: retrying the same pick fails again, so say so on the field.
          else if (updated.error.code === "CLIENT_NOT_FOUND") show({ clientId: it.wizard.errors.clientNotFound });
          else if (!showInvalid(updated)) setFailed(it.wizard.errors.saveFailed);
          return;
        }
        savedInfo.current = info;
        // A client or year change renumbers the draft (owner, 2026-10-20/21): the top bar must show the new code.
        renumbered = updated.value.code !== code.current;
        code.current = updated.value.code;
      }

      // 2. The texts, results and testimonial (saved now on a new case; flushed on an existing one).
      const saved = await texts.flushAll();
      if (unmounted.current) return;
      if (!saved) {
        focusUnsaved();
        return;
      }

      leaving = true;
      router.push(typeof href === "string" ? href : href(id));
    } catch {
      if (!unmounted.current) setFailed(creating && caseRef.current === null ? it.wizard.errors.generic : it.wizard.errors.saveFailed);
    } finally {
      // After success the button stays busy until the wizard shows step 2.
      if (!leaving && !unmounted.current) {
        busy.current = false;
        setPending(false);
        // Staying after a renumber (a text failed to save): reload the page data for the new code.
        if (renumbered) router.refresh();
      }
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void saveAndGo((id) => wizardHref(id, 2), { requireReady: true });
  }

  const missingLabels = [
    ...(name.trim() === "" ? [it.wizard.fields.name] : []),
    ...(clientId === "" ? [it.wizard.fields.client] : []),
    // Empty or outside the accepted years: pressing Avanti then names the range on the field.
    ...(!yearValid(parsedYear()) ? [it.wizard.fields.year] : []),
    ...(businessLines.length === 0 ? [it.wizard.fields.businessLine] : []),
    ...(texts.values[TITLE_FIELD].trim() === "" ? [it.wizard.fields.title] : []),
  ];
  const ready = missingLabels.length === 0 && hasClients;
  const values = texts.values;
  const filled = TEXT_FIELDS.filter((field) => values[field].trim() !== "").length;
  const titleOver = titleTooLong(values[TITLE_FIELD]);
  const titleSaveFailed = texts.failed.has(TITLE_FIELD);
  const titleLimit = fill(copy.errors.tooLong, { max: TITLE_MAX.toLocaleString("it-IT") });
  const titleMessage = titleOver ? titleLimit : titleSaveFailed ? copy.errors.saveFailed : codePoints(values[TITLE_FIELD]) >= TITLE_MAX ? titleLimit : null;

  const describedBy = (...list: (string | false | undefined)[]) => list.filter(Boolean).join(" ") || undefined;
  const fieldError = (field: Field) =>
    errors[field] === undefined ? null : (
      <p id={errorId(field)} className="font-label text-xs text-danger">
        {errors[field]}
      </p>
    );
  const errorOf = (field: Field) => errors[field] !== undefined && errorId(field);
  const reasonStart = !hasClients ? undefined : !ready ? (
    <span id={ids.reason}>{fill(it.wizard.nextReason, { fields: missingLabels.join(it.wizard.listSeparator) })}</span>
  ) : (
    <span className="font-mono">{fill(copy.counter, { n: filled, total: TEXT_FIELDS.length })}</span>
  );

  return (
    <form noValidate onSubmit={onSubmit} aria-busy={pending || undefined}>
      <div className="flex flex-col gap-3">
        <FieldCard number={1} label={<span className={CARD_LABEL}>{it.wizard.steps.details}</span>}>
          <div className="flex flex-col gap-2">
            <RequiredLabel>
              <label htmlFor={ids.name} className={FIELD_LABEL}>
                {it.wizard.fields.name}
              </label>
            </RequiredLabel>
            <input
              id={ids.name}
              name="name"
              type="text"
              autoComplete="off"
              required
              aria-required="true"
              aria-invalid={errors.name !== undefined || undefined}
              aria-describedby={describedBy(errorOf("name"))}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                clearError("name");
              }}
              onBlur={() => setTitleName(name.trim())}
              className={INPUT}
            />
            {fieldError("name")}
          </div>

          <div className="mt-2 flex flex-col gap-2">
            <RequiredLabel>
              <label htmlFor={ids.year} className={FIELD_LABEL}>
                {it.wizard.fields.year}
              </label>
            </RequiredLabel>
            <div className="relative max-w-48">
            <input
              id={ids.year}
              name="year"
              type="number"
              inputMode="numeric"
              min={yearMin}
              max={yearMax}
              step={1}
              required
              aria-required="true"
              aria-invalid={errors.year !== undefined || undefined}
              aria-describedby={describedBy(errorOf("year"))}
              value={year}
              onChange={(event) => {
                setYear(event.target.value);
                clearError("year");
              }}
              // The browser's tiny arrows are hidden; − / + below are the ones to click (owner 2026-12-14).
              className={cn(INPUT, "w-full pr-20 tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none")}
            />
            <span className="absolute inset-y-0 right-1.5 flex items-center gap-0.5">
              {([-1, 1] as const).map((delta) => (
                <button
                  key={delta}
                  type="button"
                  tabIndex={-1}
                  aria-label={delta < 0 ? it.wizard.yearStep.down : it.wizard.yearStep.up}
                  title={delta < 0 ? it.wizard.yearStep.down : it.wizard.yearStep.up}
                  disabled={delta < 0 ? stepBase() <= yearMin : stepBase() >= yearMax}
                  onClick={() => stepYear(delta)}
                  className={cn(
                    "flex size-8 items-center justify-center rounded-md text-foreground-muted hover:bg-surface-hover hover:text-foreground disabled:pointer-events-none disabled:opacity-40",
                    PRESSABLE,
                  )}
                >
                  {delta < 0 ? <Minus aria-hidden="true" className="size-4" /> : <Plus aria-hidden="true" className="size-4" />}
                </button>
              ))}
            </span>
            </div>
            {fieldError("year")}
          </div>
        </FieldCard>

        <FieldCard
          number={2}
          label={
            <RequiredLabel>
              {hasClients ? (
                <label htmlFor={ids.clientId} className={CARD_LABEL}>
                  {it.wizard.fields.client}
                </label>
              ) : (
                <span className={CARD_LABEL}>{it.wizard.fields.client}</span>
              )}
            </RequiredLabel>
          }
        >
          {hasClients ? (
            <>
              <ClientCombobox
                id={ids.clientId}
                clients={clientOptions}
                value={clientId}
                onChange={(picked) => {
                  setClientId(picked);
                  clearError("clientId");
                }}
                invalid={errors.clientId !== undefined}
                describedBy={describedBy(errorOf("clientId"))}
                className={INPUT}
              />
              {fieldError("clientId")}
            </>
          ) : (
            <p id={ids.noClients} className="font-body text-sm text-foreground">
              {noClientsNote()}
            </p>
          )}
        </FieldCard>

        <FieldCard number={3}
          label={
            <RequiredLabel>
              <span id={ids.businessLines} className={CARD_LABEL}>
                {it.wizard.fields.businessLine}
              </span>
            </RequiredLabel>
          }
        >
          <div ref={pillsRef}>
            <BusinessLinePills
              options={businessLineOptions}
              selected={businessLines}
              onToggle={(line) => {
                // Kept in display order, so an unchanged choice compares equal to the saved one.
                setBusinessLines((current) =>
                  businessLineOptions.filter((option) => (option === line ? !current.includes(option) : current.includes(option))),
                );
                clearError("businessLines");
              }}
              labelledBy={ids.businessLines}
              describedBy={describedBy(errorOf("businessLines"))}
              invalid={errors.businessLines !== undefined}
              disabled={pending}
            />
          </div>
          {fieldError("businessLines")}
        </FieldCard>
      </div>

      <h2 className={cn("mt-10 mb-4", STEP_HEADING)}>{copy.heading}</h2>

      <div className="flex flex-col gap-3">
        <FieldCard
          number={TITLE_CARD}
          label={
            <RequiredLabel>
              <label htmlFor={ids.title} className={CARD_LABEL}>
                {it.wizard.fields.title}
              </label>
            </RequiredLabel>
          }
        >
          <input
            id={ids.title}
            ref={(element) => {
              textareas.current[TITLE_FIELD] = element;
            }}
            name={TITLE_FIELD}
            type="text"
            autoComplete="off"
            required
            aria-required="true"
            aria-invalid={errors.title !== undefined || titleOver || titleSaveFailed || undefined}
            aria-describedby={describedBy(errorOf("title"), titleMessage !== null && `${ids.title}-hint`)}
            value={values[TITLE_FIELD]}
            placeholder={copy.placeholders.title}
            onChange={(event) => {
              texts.change(TITLE_FIELD, event.target.value);
              clearError("title");
            }}
            onBlur={() => void texts.save(TITLE_FIELD)}
            className={INPUT}
          />
          {fieldError("title")}
          {titleMessage !== null && (
            <p id={`${ids.title}-hint`} className={cn(FIELD_HINT, (titleOver || titleSaveFailed) && "text-danger")}>
              {titleMessage}
            </p>
          )}
        </FieldCard>
        {TEXT_FIELDS.map((field, index) => {
          const id = `${baseId}-${field}`;
          const textErrorId = `${id}-error`;
          const text = values[field];
          const over = tooLong(text);
          const atLimit = codePoints(text) >= maxChars;
          const saveFailed = texts.failed.has(field);
          const message = over ? limitMessage : saveFailed ? copy.errors.saveFailed : atLimit ? limitMessage : null;
          return (
            <FieldCard
              key={field}
              number={FIRST_TEXT_CARD + index}
              label={
                <label htmlFor={id} className={CARD_LABEL}>
                  {copy.labels[field]}
                </label>
              }
            >
              <textarea
                id={id}
                ref={(element) => {
                  textareas.current[field] = element;
                }}
                name={field}
                value={text}
                placeholder={copy.placeholders[field]}
                aria-invalid={over || saveFailed || undefined}
                aria-describedby={message === null ? undefined : textErrorId}
                onChange={(event) => texts.change(field, event.target.value)}
                onBlur={() => void texts.save(field)}
                className={TEXT_INPUT}
              />
              {message !== null && (
                <p id={textErrorId} className={cn(FIELD_HINT, (over || saveFailed) && "text-danger")}>
                  {message}
                </p>
              )}
            </FieldCard>
          );
        })}
        <ResultsFields
          firstNumber={FIRST_TEXT_CARD + TEXT_FIELDS.length}
          baseId={baseId}
          limits={storyLimits}
          rows={rows}
          quote={quote}
          author={author}
          onRowChange={changeRow}
          onQuoteChange={(text) => changeTestimonial({ ...testimonialRef.current, quote: text })}
          onAuthorChange={(text) => changeTestimonial({ ...testimonialRef.current, author: text })}
          onResultsBlur={() => void texts.save("results")}
          onTestimonialBlur={() => void texts.save("testimonial")}
          onLeave={reveal}
          revealed={revealed}
          resultsFailed={texts.failed.has("results")}
          testimonialFailed={texts.failed.has("testimonial")}
          inputs={storyInputs}
        />
      </div>

      {/* Always mounted, so screen readers announce the error line when it appears. */}
      <div role="alert" className="mt-6 font-body text-sm text-danger empty:hidden">
        {failed}
      </div>

      <div role="status" aria-live="polite" aria-relevant="additions" className="sr-only">
        {announcements.map((line) => (
          <p key={line.id}>{line.text}</p>
        ))}
      </div>

      <WizardFooter
        start={reasonStart}
        action={
          <button
            type="submit"
            aria-disabled={!ready || pending}
            aria-describedby={!hasClients ? ids.noClients : ready ? undefined : ids.reason}
            aria-busy={pending || undefined}
            className={cn(PRIMARY_ACTION, PRIMARY_ACTION_INACTIVE, !ready && "cursor-not-allowed", "h-10 px-5")}
          >
            {it.wizard.next}
          </button>
        }
      />
    </form>
  );
}
