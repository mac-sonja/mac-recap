// @vitest-environment happy-dom
// Story 4.12a: the configurator on a client's whole file (its intro, its approved cases, its
// closing). Case mode and the intro alone (client mode) are covered by configurator.test.tsx
// and configurator-client.test.tsx, unchanged.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/app/_lib/action-result";
import type { DocumentElement, Page } from "@/modules/generation";
import type { ListedAsset } from "@/modules/material";
import { CASE_TEMPLATE, CLIENT_TEMPLATE, FORMAT_IDS, starterPages, TEMPLATE_TEXT_KEYS, type BoundValues, type FormatId } from "@/modules/rendering";
import { fill, it as dict } from "@/shared/i18n/it";
import type { ClientFile, FilePartData } from "./client-file";
import { Configurator, type ConfiguratorProps } from "./configurator";
import { pageAssetIds, type MediaUploadRules } from "./media-files";
import type { ForkResult, SaveInput } from "./use-document";
import { DEBOUNCE_MS } from "../use-autosave-fields";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
const refresh = vi.fn();
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push }) }));
vi.mock("@/app/(tool)/case-studies/actions", () => ({ listAssets: vi.fn(), presignAssetUpload: vi.fn(), confirmAssetUpload: vi.fn(), setAssetFavourite: vi.fn() }));
const clientActions = vi.hoisted(() => ({
  requestClientLogoUpload: vi.fn(),
  confirmClientLogoUpload: vi.fn(),
  requestClientMaterialUpload: vi.fn(),
  confirmClientMaterialUpload: vi.fn(),
  listClientMaterial: vi.fn(),
  removeClientMaterial: vi.fn(),
}));
vi.mock("@/app/(tool)/clients/actions", () => clientActions);
const uploads = vi.hoisted(() => ({ uploadFile: vi.fn() }));
vi.mock("../../_lib/upload", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../_lib/upload")>()), uploadFile: uploads.uploadFile }));

const CLIENT_ID = "cccccccc-0000-4000-8000-000000000001";
const INTRO_ID = "44444444-0000-4000-8000-000000000001";
const INTRO_REVISION = "dddddddd-0000-4000-8000-000000000001";
const CASE_A = "aaaaaaaa-0000-4000-8000-00000000000a";
const CASE_B = "aaaaaaaa-0000-4000-8000-00000000000b";
const CLIENT_IMAGE = "bbbbbbbb-0000-4000-8000-000000000001";
const A_IMAGE = "bbbbbbbb-0000-4000-8000-0000000000a1";
const B_IMAGE = "bbbbbbbb-0000-4000-8000-0000000000b1";
const COPY_A = "eeeeeeee-0000-4000-8000-00000000000a";

const VALUES: BoundValues = {
  client: { name: "Lumen Srl", sector: "Illuminazione", description: "Lampade.", logoUrl: null, results: [{ label: "Vendite", value: "+30%" }], testimonial: null },
  case: { name: "", title: "", year: null, services: [], results: [], testimonial: null },
};

let n = 0;
const newId = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const introFormats = (): Record<FormatId, Page[]> =>
  Object.fromEntries(
    FORMAT_IDS.map((id) => [
      id,
      starterPages(CLIENT_TEMPLATE, "client_intro", id, { newId, texts: { introHead: "Chi è", outroHead: "Insieme" }, images: [], resultRows: 1, hasTestimonial: false }),
    ]),
  ) as Record<FormatId, Page[]>;
const caseFormats = (tag: string): Record<FormatId, Page[]> =>
  Object.fromEntries(
    FORMAT_IDS.map((id) => [
      id,
      starterPages(CASE_TEMPLATE, "case_history", id, {
        newId,
        texts: Object.fromEntries(TEMPLATE_TEXT_KEYS.map((k) => [k, `${tag} ${k}`])),
        images: [],
        resultRows: 1,
        hasTestimonial: false,
      }),
    ]),
  ) as Record<FormatId, Page[]>;

const introPart = (over: Partial<FilePartData> = {}): FilePartData => ({
  key: `client_intro:${INTRO_ID}`,
  subject: { kind: "client_intro", id: INTRO_ID, clientId: CLIENT_ID },
  status: "in_review",
  name: "Lumen Srl",
  code: "LUM",
  template: CLIENT_TEMPLATE,
  formats: introFormats(),
  generatedTexts: {},
  images: [],
  values: VALUES,
  revision: { id: INTRO_REVISION, version: 4, editable: true, kind: "client_intro", fork: false },
  headVersion: 3,
  assets: {},
  ...over,
});
const casePart = (id: string, name: string, code: string, own: string, over: Partial<FilePartData> = {}): FilePartData => ({
  key: `case:${id}`,
  subject: { kind: "case", id },
  status: "approved",
  name,
  code,
  template: CASE_TEMPLATE,
  formats: caseFormats(name),
  generatedTexts: {},
  images: [],
  values: { ...VALUES, case: { name: "", title: "", year: 2026, services: [], results: [{ label: "visite", value: "+10%" }], testimonial: null } },
  revision: { id: `${id.slice(0, 8)}-1111-4000-8000-000000000001`, version: 2, editable: true, kind: "case_history", fork: true },
  headVersion: 5,
  assets: {},
  ownAssetIds: [own],
  href: `/case-studies/${id}/configurator`,
  ...over,
});

const listed = (id: string, name: string): ListedAsset => ({
  id,
  kind: "image",
  originalFileName: name,
  contentType: "image/jpeg",
  sizeBytes: 1000,
  createdAt: "2026-11-06T10:00:00Z",
  isFavourite: false,
  thumbnailUrl: null,
  thumbnailPending: false,
});
const RULES: MediaUploadRules = { maxFiles: 3, maxFileBytes: 50 * 1024 * 1024, contentTypes: ["image/jpeg"], imagePixels: { min: 1600, max: 8000 } };

const FIELD_OPTIONS: NonNullable<ConfiguratorProps["fieldOptions"]> = {
  sectors: [{ key: "illuminazione", label: "Illuminazione" }],
  limits: {
    nameMax: 120,
    briefMax: 5000,
    resultLabelMax: 80,
    resultValueMax: 20,
    testimonialQuoteMax: 600,
    testimonialAuthorMax: 120,
    sectorLabelMin: 2,
    sectorLabelMax: 40,
    logoTypes: ["image/png"],
    logoMaxBytes: 5 * 1024 * 1024,
    logoMinShortSide: 400,
  },
  years: { min: 1900, max: 2100 },
  businessLines: ["branding"],
};

type Save = (input: SaveInput) => Promise<ActionResult<{ version: number }>>;
const savedOk: Save = async (input) => ({ ok: true, value: { version: input.expectedVersion + 1 } });
const forkedOk = async (input: { expectedHeadVersion: number }): Promise<ActionResult<ForkResult>> => ({
  ok: true,
  value: { revisionId: COPY_A, version: 0, headVersion: input.expectedHeadVersion + 1 },
});

function setup({
  intro = introPart(),
  cases = [casePart(CASE_A, "Rebrand", "LUM-2026-02", A_IMAGE), casePart(CASE_B, "Showroom", "LUM-2026-01", B_IMAGE)],
  onSaveIntro = vi.fn(savedOk),
  onSaveCase = vi.fn(savedOk),
  onForkCase = vi.fn(forkedOk),
  onReload = vi.fn<ClientFile["onReload"]>(async () => ({ ok: true, value: null })),
  onApprove,
  onForkIntro,
  onUpdateApproved,
  onDiscard,
  fields,
  onReorderCases,
  caseOrder,
  mediaRemoval,
}: {
  mediaRemoval?: ConfiguratorProps["mediaRemoval"];
  intro?: FilePartData | null;
  cases?: FilePartData[];
  onSaveIntro?: Save;
  onSaveCase?: Save;
  onForkCase?: ClientFile["onForkCase"];
  onReload?: ClientFile["onReload"];
  onApprove?: ConfiguratorProps["onApprove"];
  onForkIntro?: ClientFile["onForkIntro"];
  onUpdateApproved?: ConfiguratorProps["onUpdateApproved"];
  onDiscard?: ConfiguratorProps["onDiscard"];
  /** The client's fields and their saves. */
  fields?: { updateClient: ReturnType<typeof vi.fn> };
  /** Story 4.12b: the cases' order save; undefined: the rows don't move. */
  onReorderCases?: ClientFile["onReorderCases"];
  /** Story 4.12b: the server's saved order (case ids). */
  caseOrder?: string[];
} = {}) {
  const file: ClientFile = {
    clientId: CLIENT_ID,
    intro,
    cases,
    onSaveIntro,
    onSaveCase,
    onForkCase,
    onReload,
    ...(onForkIntro === undefined ? {} : { onForkIntro }),
    ...(onReorderCases === undefined ? {} : { onReorderCases }),
    ...(caseOrder === undefined ? {} : { caseOrder }),
  };
  render(
    <Configurator
      subject={{ kind: "client_file", id: CLIENT_ID, clientId: CLIENT_ID }}
      revision={null}
      onSave={onSaveIntro}
      header={{ name: "Lumen Srl · Pagine cliente", code: "LUM", ...(intro === null ? {} : { status: intro.status }) }}
      back={{ href: `/clients/${CLIENT_ID}`, label: dict.configurator.clientBack }}
      template={CLIENT_TEMPLATE}
      formats={Object.fromEntries(FORMAT_IDS.map((id) => [id, []])) as unknown as ConfiguratorProps["formats"]}
      assets={{}}
      values={VALUES}
      generatedTexts={{}}
      images={[]}
      trial={false}
      theme="system"
      media={[listed(CLIENT_IMAGE, "client.jpg")]}
      clientMedia={[listed(A_IMAGE, "a.jpg"), listed(B_IMAGE, "b.jpg")]}
      mediaRules={RULES}
      onApprove={onApprove}
      onUpdateApproved={onUpdateApproved}
      onDiscard={onDiscard}
      headVersion={3}
      mediaRemoval={mediaRemoval}
      file={file}
      {...(fields === undefined
        ? {}
        : {
            fields: {
              client: { id: CLIENT_ID, name: "Lumen Srl", industry: "illuminazione", description: "Lampade.", logoId: "eeeeeeee-0000-4000-8000-000000000001" },
              record: { results: [{ label: "Vendite", value: "+30%" }], testimonial: { quote: "", author: "" } },
            },
            fieldOptions: FIELD_OPTIONS,
            fieldActions: {
              updateClient: fields.updateClient,
              addClientSector: vi.fn(),
              saveClientResults: vi.fn(async () => ({ ok: true as const, value: null })),
              saveClientTestimonial: vi.fn(async () => ({ ok: true as const, value: null })),
            } as unknown as NonNullable<ConfiguratorProps["fieldActions"]>,
          })}
    />,
  );
  return { file, onSaveIntro, onSaveCase, onForkCase, onReload };
}

const canvas = () => screen.getByRole("region", { name: dict.configurator.canvas.label, hidden: true });
const rightPanel = () => document.querySelector<HTMLElement>(`aside[aria-label="${dict.configurator.panels.right}"]`)!;
const header = () => document.querySelector<HTMLElement>("header")!;
const status = () => screen.getByRole("status", { hidden: true });
const pageNode = (pageKey: string) => canvas().querySelector<HTMLElement>(`[data-canvas-page="${pageKey}"]`);
const groups = () => [...canvas().querySelectorAll<HTMLElement>("[data-canvas-group]")].map((g) => g.dataset.canvasGroup);
async function flush() {
  for (let i = 0; i < 10; i += 1) await act(async () => {});
}

/** The first own text (no binding) of `page`: its id and words. */
function ownText(page: Page): { id: string; text: string } {
  const walk = (elements: readonly DocumentElement[]): { id: string; text: string } | undefined => {
    for (const el of elements) {
      if (el.type === "text" && el.binding === undefined && el.text !== undefined && el.text !== "") return { id: el.elementId, text: el.text };
      if (el.type === "text_group" || el.type === "row") {
        const inner = walk(el.items as readonly DocumentElement[]);
        if (inner !== undefined) return inner;
      }
    }
    return undefined;
  };
  for (const block of page.blocks) {
    const found = walk(block.elements);
    if (found !== undefined) return found;
  }
  throw new Error(`no own text on ${page.pageKey}`);
}
/** Types `text` into element `id` of the file page `pageKey`, then Esc (the session ends and saves). */
async function type(pageKey: string, id: string, text: string) {
  const target = () => pageNode(pageKey)!.querySelector<HTMLElement>(`[data-element-id="${id}"]`)!;
  fireEvent.doubleClick(target());
  target().textContent = text;
  fireEvent.input(target());
  fireEvent.keyDown(target(), { key: "Escape" });
  await flush();
}
const shownText = (pageKey: string, id: string) => pageNode(pageKey)!.querySelector<HTMLElement>(`[data-element-id="${id}"]`)!.textContent;

const debounce = async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, DEBOUNCE_MS + 50));
  });
  await flush();
};

beforeEach(() => {
  n = 0;
  for (const fn of Object.values(clientActions)) fn.mockReset();
  uploads.uploadFile.mockReset().mockResolvedValue(undefined);
  Element.prototype.scrollIntoView = vi.fn();
  push.mockReset();
  refresh.mockReset();
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Configurator on a client's whole file (Story 4.12a)", () => {
  it("shows Introduzione, each case (newest first, as given) and Chiusura, a case without its own intro pages", async () => {
    setup();
    await flush();
    expect(groups()).toEqual(["client_intro", `case:${CASE_A}`, `case:${CASE_B}`, "client_closing"]);
    const headings = [...canvas().querySelectorAll<HTMLElement>("[data-canvas-group]")].map((g) => g.textContent);
    expect(headings).toEqual([
      dict.configurator.clientSections.intro,
      fill(dict.configurator.file.caseLabel, { code: "LUM-2026-02", name: "Rebrand" }),
      fill(dict.configurator.file.caseLabel, { code: "LUM-2026-01", name: "Showroom" }),
      dict.configurator.clientSections.outro,
    ]);
    // The case's own intro page is left out; its other pages, Risultati e testimonial included, stay.
    expect(pageNode(`case:${CASE_A}|intro`)).toBeNull();
    expect(pageNode(`case:${CASE_A}|content`)).not.toBeNull();
    expect(pageNode(`case:${CASE_A}|results`)).not.toBeNull();
    expect(pageNode("client_intro|intro")).not.toBeNull();
    expect(pageNode("client_closing|results")).not.toBeNull();
    // Pages are numbered on through the file.
    const labels = [...canvas().querySelectorAll("span.truncate")].map((s) => s.textContent);
    expect(labels[0]).toBe("1");
    expect(labels.at(-1)).toBe(String(labels.length));
    // MAC's intro opens the file once and MAC's outro closes it once, read-only.
    const brand = [...canvas().querySelectorAll<HTMLElement>("[data-brand-page]")];
    expect(brand.map((b) => b.dataset.brandPage)).toEqual(["mac-brand-intro", "mac-brand-outro"]);
    const order = [...canvas().querySelectorAll<HTMLElement>("[data-brand-page], [data-canvas-page]")].map((n) => n.dataset.brandPage ?? n.dataset.canvasPage);
    expect([order[0], order.at(-1)]).toEqual(["mac-brand-intro", "mac-brand-outro"]);
    expect(labels[0]).toBe("1");
    expect(brand[0]!.querySelector("[contenteditable]")).toBeNull();
  });

  it("leaves out a case's Carosello Chiusura (the file ends with the client's)", async () => {
    setup();
    fireEvent.click(within(header()).getByRole("button", { name: new RegExp(dict.configurator.formats.carosello_1_1), hidden: true }));
    await flush();
    expect(pageNode(`case:${CASE_A}|closing`)).toBeNull();
    expect(pageNode(`case:${CASE_A}|results`)).not.toBeNull();
    expect(pageNode("client_closing|closing")).not.toBeNull();
  });

  it("lists Introduzione, a row per case with its page count, then Chiusura in Pagine; a row scrolls the canvas to its case", async () => {
    setup();
    await flush();
    const eyebrows = [...rightPanel().querySelectorAll("p")].map((p) => p.textContent);
    expect(eyebrows).toEqual(expect.arrayContaining([dict.configurator.clientSections.intro, dict.configurator.file.projects, dict.configurator.clientSections.outro]));
    const row = rightPanel().querySelector<HTMLElement>(`[data-project="case:${CASE_B}"]`)!;
    expect(row.textContent).toContain("Showroom");
    expect(row.textContent).toContain(fill(dict.configurator.file.projectPages, { code: "LUM-2026-01", n: 2 }));
    expect(row.getAttribute("draggable")).toBeNull();
    const scroll = vi.fn();
    canvas().querySelector<HTMLElement>(`[data-canvas-group="case:${CASE_B}"]`)!.scrollIntoView = scroll;
    fireEvent.click(row);
    expect(scroll).toHaveBeenCalledTimes(1);
  });

  it("an edit on a case forks its approved revision, saves the case's whole document to the copy, and marks it unpublished", async () => {
    const { onSaveCase, onForkCase, onSaveIntro, file } = setup();
    await flush();
    const page = file.cases[0]!.formats.presentazione_16_9.find((p) => p.pageKey === "content")!;
    const text = ownText(page);
    await type(`case:${CASE_A}|content`, text.id, "Nuove parole");
    expect(onForkCase).toHaveBeenCalledExactlyOnceWith({ caseId: CASE_A, expectedHeadVersion: 5 });
    expect(onSaveCase).toHaveBeenCalledTimes(1);
    const sent = vi.mocked(onSaveCase).mock.calls[0]![0];
    expect(sent).toMatchObject({ caseId: CASE_A, revisionId: COPY_A, expectedVersion: 0, doc: { kind: "case_history", template: CASE_TEMPLATE } });
    // Saved with its own page keys, its hidden pages (its intro) kept where they were.
    const saved = sent.doc.formats.presentazione_16_9.pages;
    expect(saved.map((p) => p.pageKey)).toEqual(file.cases[0]!.formats.presentazione_16_9.map((p) => p.pageKey));
    expect(JSON.stringify(saved)).toContain("Nuove parole");
    expect(onSaveIntro).not.toHaveBeenCalled();
    // Its heading says so, with the link to the case's own configurator.
    const note = canvas().querySelector(`[data-canvas-group="case:${CASE_A}"]`)!.nextElementSibling as HTMLElement;
    expect(note.textContent).toContain(dict.configurator.file.unpublished);
    expect(within(note).getByRole("link", { name: dict.configurator.file.openCase, hidden: true }).getAttribute("href")).toBe(`/case-studies/${CASE_A}/configurator`);
    expect(canvas().querySelector(`[data-canvas-group="case:${CASE_B}"]`)!.nextElementSibling?.textContent ?? "").not.toContain(dict.configurator.file.unpublished);
  });

  it("an edit on the intro saves to the intro, by clientIntroId", async () => {
    const { onSaveIntro, onSaveCase, file } = setup();
    await flush();
    const text = ownText(file.intro!.formats.presentazione_16_9[0]!);
    await type("client_intro|intro", text.id, "Chi è davvero");
    expect(vi.mocked(onSaveIntro).mock.calls[0]![0]).toMatchObject({ clientIntroId: INTRO_ID, revisionId: INTRO_REVISION, expectedVersion: 4, doc: { kind: "client_intro" } });
    expect(onSaveCase).not.toHaveBeenCalled();
  });

  it("⌘Z undoes across the whole file: the intro edit, then the case's", async () => {
    const { file } = setup();
    await flush();
    const caseText = ownText(file.cases[0]!.formats.presentazione_16_9.find((p) => p.pageKey === "content")!);
    const introText = ownText(file.intro!.formats.presentazione_16_9[0]!);
    await type(`case:${CASE_A}|content`, caseText.id, "Case cambiata");
    await type("client_intro|intro", introText.id, "Intro cambiata");
    expect(shownText(`case:${CASE_A}|content`, caseText.id)).toBe("Case cambiata");
    expect(shownText("client_intro|intro", introText.id)).toBe("Intro cambiata");
    fireEvent.keyDown(document.body, { key: "z", metaKey: true });
    await flush();
    expect(shownText("client_intro|intro", introText.id)).toBe(introText.text);
    expect(shownText(`case:${CASE_A}|content`, caseText.id)).toBe("Case cambiata");
    fireEvent.keyDown(document.body, { key: "z", metaKey: true });
    await flush();
    expect(shownText(`case:${CASE_A}|content`, caseText.id)).toBe(caseText.text);
  });

  it("a stale save on one case reloads that case alone; the other parts keep their edits", async () => {
    const fresh = casePart(CASE_B, "Showroom", "LUM-2026-01", B_IMAGE, { revision: { id: "ffffffff-0000-4000-8000-00000000000b", version: 9, editable: true, kind: "case_history", fork: false } });
    const freshText = ownText(fresh.formats.presentazione_16_9.find((p) => p.pageKey === "content")!);
    const onReload = vi.fn<ClientFile["onReload"]>(async () => ({ ok: true, value: fresh }));
    const onSaveCase = vi.fn<Save>(async (input) =>
      "caseId" in input && input.caseId === CASE_B ? { ok: false, status: 409, error: { code: "STALE_REVISION", message: "m" } } : savedOk(input),
    );
    const { file } = setup({ onReload, onSaveCase });
    await flush();
    const aText = ownText(file.cases[0]!.formats.presentazione_16_9.find((p) => p.pageKey === "content")!);
    const introText = ownText(file.intro!.formats.presentazione_16_9[0]!);
    const bText = ownText(file.cases[1]!.formats.presentazione_16_9.find((p) => p.pageKey === "content")!);
    await type(`case:${CASE_A}|content`, aText.id, "A cambiata");
    await type("client_intro|intro", introText.id, "Intro cambiata");
    await type(`case:${CASE_B}|content`, bText.id, "B cambiata");
    expect(onReload).toHaveBeenCalledExactlyOnceWith({ clientId: CLIENT_ID, part: "case", caseId: CASE_B });
    expect(refresh).not.toHaveBeenCalled();
    expect(shownText(`case:${CASE_B}|content`, freshText.id)).toBe(freshText.text);
    expect(shownText(`case:${CASE_A}|content`, aText.id)).toBe("A cambiata");
    expect(shownText("client_intro|intro", introText.id)).toBe("Intro cambiata");
    expect(status().textContent).toBe(fill(dict.configurator.file.partReloaded, { part: fill(dict.configurator.file.casePart, { code: "LUM-2026-01" }) }));
    // B's next edit saves to its fresh revision, with its version.
    await type(`case:${CASE_B}|content`, freshText.id, "B di nuovo");
    expect(onSaveCase.mock.calls.at(-1)![0]).toMatchObject({ caseId: CASE_B, revisionId: "ffffffff-0000-4000-8000-00000000000b", expectedVersion: 9 });
  });

  it("deleting a case's page asks first, naming the case; Annulla keeps it, Elimina deletes it from the case", async () => {
    const { onSaveCase } = setup();
    await flush();
    const bin = () => canvas().querySelector<HTMLElement>(`[data-delete-page="case:${CASE_A}|content"]`);
    fireEvent.click(bin()!);
    const dialog = document.querySelector<HTMLElement>("dialog[open]")!;
    expect(dialog.textContent).toContain(dict.configurator.file.deleteTitle);
    expect(dialog.textContent).toContain(fill(dict.configurator.file.deleteDescription, { code: "LUM-2026-02", name: "Rebrand" }));
    fireEvent.click(within(dialog).getByRole("button", { name: dict.configurator.file.deleteCancel, hidden: true }));
    await flush();
    expect(pageNode(`case:${CASE_A}|content`)).not.toBeNull();
    expect(onSaveCase).not.toHaveBeenCalled();
    fireEvent.click(bin()!);
    fireEvent.click(within(document.querySelector<HTMLElement>("dialog[open]")!).getByRole("button", { name: dict.configurator.file.deleteConfirm, hidden: true }));
    await flush();
    expect(pageNode(`case:${CASE_A}|content`)).toBeNull();
    await debounce();
    expect(onSaveCase).toHaveBeenCalledTimes(1);
    const sent = vi.mocked(onSaveCase).mock.calls[0]![0];
    expect(sent).toMatchObject({ caseId: CASE_A });
    expect(sent.doc.formats.presentazione_16_9.pages.map((p) => p.pageKey)).toEqual(["intro", "results"]);
  });

  it("deleting a page of the client's intro asks nothing, as before; no part's intro page has Elimina (owner, 2026-12-02)", async () => {
    setup();
    await flush();
    expect(canvas().querySelector('[data-delete-page="client_intro|intro"]')).toBeNull();
    expect([...canvas().querySelectorAll<HTMLElement>("[data-delete-page]")].some((b) => b.dataset.deletePage!.endsWith("|intro"))).toBe(false);
    fireEvent.click(canvas().querySelector<HTMLElement>('[data-delete-page="client_closing|results"]')!);
    await flush();
    expect(document.querySelector("dialog[open]")).toBeNull();
    expect(pageNode("client_closing|results")).toBeNull();
    expect(status().textContent).toBe(dict.configurator.pages.deleted);
  });

  it("refuses another case's image on a case's page, and places the client's", async () => {
    const { onSaveCase } = setup();
    await flush();
    const page = pageNode(`case:${CASE_B}|content`)!;
    const block = page.querySelector<HTMLElement>("[data-block-id]")!;
    fireEvent.click(block);
    fireEvent.click(within(rightPanel()).getByRole("button", { name: dict.configurator.tabs.media, hidden: true }));
    const tile = (name: string) => [...rightPanel().querySelectorAll<HTMLElement>("button")].find((b) => b.textContent?.includes(name) || b.getAttribute("aria-label")?.includes(name));
    fireEvent.click(tile("a.jpg")!);
    await flush();
    expect(status().textContent).toBe(dict.configurator.file.otherCase);
    expect(onSaveCase).not.toHaveBeenCalled();
    expect(page.querySelector(`[data-asset-id="${A_IMAGE}"], img[src*="${A_IMAGE}"]`)).toBeNull();
    fireEvent.click(tile("client.jpg")!);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, DEBOUNCE_MS + 50));
    });
    await flush();
    expect(onSaveCase).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(vi.mocked(onSaveCase).mock.calls[0]![0].doc)).toContain(CLIENT_IMAGE);
  });

  it("refuses a block moved into another part, saving nothing", async () => {
    const { onSaveCase, onSaveIntro } = setup();
    await flush();
    const from = pageNode(`case:${CASE_A}|content`)!.querySelector<HTMLElement>("[data-block-id]")!;
    fireEvent.click(from);
    const grip = canvas().querySelector<HTMLElement>("[data-grip]")!;
    const data = new Map<string, string>();
    const dataTransfer = { setData: (k: string, v: string) => data.set(k, v), getData: (k: string) => data.get(k) ?? "", get types() { return [...data.keys()]; }, setDragImage: () => {}, effectAllowed: "", dropEffect: "" };
    fireEvent.dragStart(grip, { dataTransfer });
    fireEvent.drop(pageNode("client_intro|intro")!, { dataTransfer });
    await flush();
    expect(status().textContent).toBe(dict.configurator.file.otherPart);
    await debounce();
    expect(onSaveCase).not.toHaveBeenCalled();
    expect(onSaveIntro).not.toHaveBeenCalled();
  });

  it("+ Aggiungi pagina adds to the selected page's part, counting that part's pages only", async () => {
    // Enough cases that the whole file has more pages than one document may hold.
    const many = Array.from({ length: 26 }, (_, i) => casePart(`aaaaaaaa-0000-4000-8000-0000000001${String(i).padStart(2, "0")}`, `Case ${i}`, `LUM-${i}`, A_IMAGE));
    const { onSaveCase, file } = setup({ cases: many });
    await flush();
    const key = many[3]!.key;
    fireEvent.click(pageNode(`${key}|content`)!);
    fireEvent.click(within(canvas()).getByRole("button", { name: dict.configurator.pages.add, hidden: true }));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, DEBOUNCE_MS + 50));
    });
    await flush();
    expect(status().textContent).not.toContain(String(50));
    const sent = vi.mocked(onSaveCase).mock.calls.at(-1)![0];
    expect(sent).toMatchObject({ caseId: many[3]!.subject.id });
    const before = file.cases[3]!.formats.presentazione_16_9.map((p) => p.pageKey);
    const after = sent.doc.formats.presentazione_16_9.pages.map((p) => p.pageKey);
    expect(after).toHaveLength(before.length + 1);
    expect(after.slice(0, 2)).toEqual(before.slice(0, 2));
    expect(after[2]).toMatch(/^p-/);
  });

  it("Approva approves the intro alone, measured on its own pages", async () => {
    const onApprove = vi.fn<NonNullable<ConfiguratorProps["onApprove"]>>(async () => ({ ok: true, value: { waiting: false } }));
    setup({ onApprove });
    await flush();
    fireEvent.click(within(header()).getByRole("button", { name: dict.configurator.approve, hidden: true }));
    fireEvent.click(within(document.querySelector<HTMLElement>("dialog[open]")!).getByRole("button", { name: dict.configurator.approval.confirm, hidden: true }));
    await flush();
    expect(onApprove).toHaveBeenCalledExactlyOnceWith({
      clientIntroId: INTRO_ID,
      revisionId: INTRO_REVISION,
      expectedRevisionVersion: 4,
      expectedHeadVersion: 3,
      overflow: Object.fromEntries(FORMAT_IDS.map((id) => [id, false])),
    });
    expect(push).toHaveBeenCalledExactlyOnceWith(`/clients/${CLIENT_ID}`);
  });

  it("with the intro not ready, Introduzione and Chiusura say so, the cases show, and there is no Approva", async () => {
    setup({ intro: null });
    await flush();
    expect(groups()).toEqual(["client_intro", `case:${CASE_A}`, `case:${CASE_B}`, "client_closing"]);
    expect(canvas().textContent!.split(dict.configurator.file.introNotReady).length - 1).toBe(2);
    expect(within(header()).queryByRole("button", { name: dict.configurator.approve, hidden: true })).toBeNull();
    expect(pageNode(`case:${CASE_A}|content`)).not.toBeNull();
  });
  it("a stale save whose part left the file drops its pages and says so, with no page reload", async () => {
    const onReload = vi.fn<ClientFile["onReload"]>(async () => ({ ok: true, value: null }));
    const onSaveCase = vi.fn<Save>(async () => ({ ok: false, status: 409, error: { code: "STALE_REVISION", message: "m" } }));
    const reload = vi.fn();
    vi.spyOn(window, "location", "get").mockReturnValue({ ...window.location, reload } as Location);
    const { file } = setup({ onReload, onSaveCase });
    await flush();
    const text = ownText(file.cases[1]!.formats.presentazione_16_9.find((p) => p.pageKey === "content")!);
    await type(`case:${CASE_B}|content`, text.id, "B cambiata");
    expect(onReload).toHaveBeenCalledExactlyOnceWith({ clientId: CLIENT_ID, part: "case", caseId: CASE_B });
    expect(groups()).toEqual(["client_intro", `case:${CASE_A}`, "client_closing"]);
    expect(pageNode(`case:${CASE_B}|content`)).toBeNull();
    expect(status().textContent).toBe(fill(dict.configurator.file.caseGone, { code: "LUM-2026-01" }));
    expect(reload).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it("a part that can't be read again says so and loads the whole page afresh", async () => {
    const onReload = vi.fn<ClientFile["onReload"]>(async () => ({ ok: false, status: 500, error: { code: "REVISION_LOOKUP_FAILED", message: "m" } }));
    const onSaveCase = vi.fn<Save>(async () => ({ ok: false, status: 409, error: { code: "STALE_REVISION", message: "m" } }));
    const reload = vi.fn();
    vi.spyOn(window, "location", "get").mockReturnValue({ ...window.location, reload } as Location);
    const { file } = setup({ onReload, onSaveCase });
    await flush();
    const text = ownText(file.cases[0]!.formats.presentazione_16_9.find((p) => p.pageKey === "content")!);
    await type(`case:${CASE_A}|content`, text.id, "A cambiata");
    expect(status().textContent).toBe(dict.configurator.file.reloadFailed);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(refresh).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it("a stale intro save reads the intro again, alone", async () => {
    const fresh = introPart({ revision: { id: "dddddddd-0000-4000-8000-000000000009", version: 7, editable: true, kind: "client_intro", fork: false } });
    const freshText = ownText(fresh.formats.presentazione_16_9[0]!);
    const onReload = vi.fn<ClientFile["onReload"]>(async () => ({ ok: true, value: fresh }));
    const onSaveIntro = vi.fn<Save>(async () => ({ ok: false, status: 409, error: { code: "STALE_REVISION", message: "m" } }));
    const { file, onSaveCase } = setup({ onReload, onSaveIntro });
    await flush();
    const text = ownText(file.intro!.formats.presentazione_16_9[0]!);
    await type("client_intro|intro", text.id, "Intro cambiata");
    expect(onReload).toHaveBeenCalledExactlyOnceWith({ clientId: CLIENT_ID, part: "client_intro" });
    expect(status().textContent).toBe(fill(dict.configurator.file.partReloaded, { part: dict.configurator.file.introPart }));
    expect(shownText("client_intro|intro", freshText.id)).toBe(freshText.text);
    expect(onSaveCase).not.toHaveBeenCalled();
  });

  it("Ripristina on a part's page rebuilds it from that part's template, with that part's rows (owner, 2026-12-02)", async () => {
    const { onSaveIntro, onSaveCase } = setup();
    await flush();
    const restoreOf = (key: string) => canvas().querySelector<HTMLElement>(`[data-restore-page="${key}"]`);
    expect(restoreOf("client_closing|results")).not.toBeNull();
    expect(restoreOf(`case:${CASE_A}|content`)).not.toBeNull();
    fireEvent.click(restoreOf("client_closing|results")!);
    expect(status().textContent).toBe(dict.configurator.pages.restored);
    await debounce();
    expect(onSaveIntro).toHaveBeenCalledTimes(1);
    const results = vi.mocked(onSaveIntro).mock.calls[0]![0].doc.formats.presentazione_16_9.pages.find((p: Page) => p.pageKey === "results")!;
    // The client template's Risultati, with the client's one row.
    expect(JSON.stringify(results).match(/"field":"resultValue"/g)).toHaveLength(1);
    fireEvent.click(restoreOf(`case:${CASE_A}|content`)!);
    expect(status().textContent).toBe(dict.configurator.pages.restored);
    await debounce();
    expect(onSaveCase).toHaveBeenCalledTimes(1);
    const content = vi.mocked(onSaveCase).mock.calls[0]![0].doc.formats.presentazione_16_9.pages.find((p: Page) => p.pageKey === "content")!;
    // The case template's 3 immagini.
    expect(content.grid.layoutId).toBe("content_3");
  });

  it("refuses an edit of a part that can't be edited here, changing nothing", async () => {
    const { onSaveIntro } = setup({ intro: introPart({ revision: { id: INTRO_REVISION, version: 4, editable: false, kind: "client_intro", fork: false } }) });
    await flush();
    fireEvent.click(canvas().querySelector<HTMLElement>('[data-delete-page="client_closing|results"]')!);
    await flush();
    expect(status().textContent).toBe(dict.configurator.file.locked);
    expect(pageNode("client_closing|results")).not.toBeNull();
    await debounce();
    expect(onSaveIntro).not.toHaveBeenCalled();
  });

  describe("an Approvato intro with a copy pending, in the file", () => {
    const u = dict.configurator.approvedEdit;
    const COPY = "dddddddd-0000-4000-8000-0000000000c1";
    const approvedIntro = () => introPart({ status: "approved", revision: { id: COPY, version: 2, editable: true, kind: "client_intro", fork: false }, headVersion: 6 });
    const dialog = () => document.querySelector<HTMLElement>("dialog[open]")!;

    it("Aggiorna updates the intro's copy by clientIntroId", async () => {
      const onUpdateApproved = vi.fn<NonNullable<ConfiguratorProps["onUpdateApproved"]>>(async () => ({ ok: true, value: undefined }));
      setup({ intro: approvedIntro(), onUpdateApproved, onDiscard: vi.fn(), onForkIntro: vi.fn() });
      await flush();
      fireEvent.click(within(header()).getByRole("button", { name: u.update, hidden: true }));
      await flush();
      expect(onUpdateApproved).toHaveBeenCalledExactlyOnceWith({
        clientIntroId: INTRO_ID,
        revisionId: COPY,
        expectedRevisionVersion: 2,
        expectedHeadVersion: 6,
        overflow: Object.fromEntries(FORMAT_IDS.map((id) => [id, false])),
      });
      expect(status().textContent).toBe(u.updated);
    });

    it("Scarta drops the intro's copy by clientIntroId and goes back to the client page (owner, 2026-12-02)", async () => {
      const onDiscard = vi.fn<NonNullable<ConfiguratorProps["onDiscard"]>>(async () => ({ ok: true, value: undefined }));
      const onReload = vi.fn<ClientFile["onReload"]>(async () => ({ ok: true, value: introPart({ status: "approved", revision: { id: INTRO_REVISION, version: 4, editable: true, kind: "client_intro", fork: true } }) }));
      setup({ intro: approvedIntro(), onDiscard, onReload, onUpdateApproved: vi.fn(), onForkIntro: vi.fn() });
      await flush();
      fireEvent.click(within(header()).getByRole("button", { name: u.discard, hidden: true }));
      fireEvent.click(within(dialog()).getByRole("button", { name: u.discardConfirm, hidden: true }));
      await flush();
      expect(onDiscard).toHaveBeenCalledExactlyOnceWith({ clientIntroId: INTRO_ID, revisionId: COPY, expectedHeadVersion: 6 });
      expect(push).toHaveBeenCalledExactlyOnceWith(`/clients/${CLIENT_ID}`);
      expect(onReload).not.toHaveBeenCalled();
      expect(refresh).not.toHaveBeenCalled();
    });

    it("keeps the client's fields editable in the file: a new name saves through updateClient", async () => {
      const updateClient = vi.fn(async () => ({ ok: true as const, value: null }));
      const { file } = setup({ intro: approvedIntro(), fields: { updateClient } });
      await flush();
      const pages = file.intro!.formats.presentazione_16_9;
      let at: { pageKey: string; id: string } | undefined;
      const walk = (pageKey: string, elements: readonly DocumentElement[]) => {
        for (const el of elements) {
          if (at === undefined && el.type === "text" && el.binding?.record === "client" && el.binding.field === "name") at = { pageKey, id: el.elementId };
          if (el.type === "text_group" || el.type === "row") walk(pageKey, el.items as readonly DocumentElement[]);
        }
      };
      for (const page of pages) for (const block of page.blocks) walk(page.pageKey, block.elements);
      const segment = pages.find((p) => p.pageKey === at!.pageKey)!.role === "outro" ? "client_closing" : "client_intro";
      const target = () => pageNode(`${segment}|${at!.pageKey}`)!.querySelector<HTMLElement>(`[data-element-id="${at!.id}"]`)!;
      fireEvent.doubleClick(target());
      target().textContent = "Lumen Spa";
      fireEvent.input(target());
      fireEvent.keyDown(target(), { key: "Enter" });
      await flush();
      expect(updateClient).toHaveBeenCalledExactlyOnceWith({ clientId: CLIENT_ID, name: "Lumen Spa", industry: "illuminazione", description: "Lampade.", logoId: "eeeeeeee-0000-4000-8000-000000000001" });
    });
  });

  it("uploads a dropped image to the client's material, by the client's id", async () => {
    const ADDED = "bbbbbbbb-0000-4000-8000-000000000002";
    clientActions.requestClientMaterialUpload.mockResolvedValue({ ok: true, value: { assetId: ADDED, url: "https://storage.test/u", method: "PUT", headers: {} } });
    clientActions.confirmClientMaterialUpload.mockResolvedValue({ ok: true, value: { id: ADDED } });
    clientActions.listClientMaterial.mockResolvedValue({ ok: true, value: [] });
    setup();
    await flush();
    fireEvent.click(within(rightPanel()).getByRole("button", { name: dict.configurator.tabs.media, hidden: true }));
    const zone = within(rightPanel()).getByRole("button", { name: `${dict.configurator.media.drop.lead}, ${dict.configurator.media.drop.choose}`, hidden: true });
    fireEvent.drop(zone, { dataTransfer: { files: [new File(["x"], "nuova.jpg", { type: "image/jpeg" })], dropEffect: "copy" } });
    await flush();
    expect(clientActions.requestClientMaterialUpload).toHaveBeenCalledWith({ clientId: CLIENT_ID, contentType: "image/jpeg", sizeBytes: 1 });
    expect(clientActions.confirmClientMaterialUpload).toHaveBeenCalledWith({ clientId: CLIENT_ID, assetId: ADDED, contentType: "image/jpeg", fileName: "nuova.jpg" });
  });
});

describe("Reordering the client's cases (Story 4.12b)", () => {
  const CASE_C = "aaaaaaaa-0000-4000-8000-00000000000c";
  const C_IMAGE = "bbbbbbbb-0000-4000-8000-0000000000c1";
  const threeCases = () => [
    casePart(CASE_A, "Rebrand", "LUM-2026-02", A_IMAGE),
    casePart(CASE_B, "Showroom", "LUM-2026-01", B_IMAGE),
    casePart(CASE_C, "Catalogo", "LUM-2025-01", C_IMAGE),
  ];
  type Reorder = NonNullable<ClientFile["onReorderCases"]>;
  const reorderedOk: Reorder = async (input) => ({ ok: true, value: { caseIds: input.caseIds } });
  const row = (id: string) => rightPanel().querySelector<HTMLElement>(`[data-project="case:${id}"]`)!;
  const rows = () => [...rightPanel().querySelectorAll<HTMLElement>("[data-project]")].map((r) => r.dataset.project);
  const caseGroups = () => groups().filter((g) => g?.startsWith("case:"));
  /** A drag's data, shared by its events. */
  const dragData = () => {
    const data = new Map<string, string>();
    return {
      setData: (k: string, v: string) => data.set(k, v),
      getData: (k: string) => data.get(k) ?? "",
      get types() {
        return [...data.keys()];
      },
      setDragImage: () => {},
      effectAllowed: "",
      dropEffect: "",
    };
  };
  const drag = async (from: string, onto: string) => {
    const dataTransfer = dragData();
    fireEvent.dragStart(row(from), { dataTransfer });
    fireEvent.dragOver(row(onto), { dataTransfer });
    fireEvent.drop(row(onto), { dataTransfer });
    fireEvent.dragEnd(row(from), { dataTransfer });
    await flush();
  };

  it("a row dropped on another moves that case there, in the canvas and Pagine of every format, and saves the order at once", async () => {
    const onReorderCases = vi.fn<Reorder>(reorderedOk);
    const { onSaveCase, onSaveIntro } = setup({ cases: threeCases(), onReorderCases });
    await flush();
    expect(row(CASE_C).getAttribute("draggable")).toBe("true");
    await drag(CASE_C, CASE_A);
    expect(caseGroups()).toEqual([`case:${CASE_C}`, `case:${CASE_A}`, `case:${CASE_B}`]);
    expect(rows()).toEqual([`case:${CASE_C}`, `case:${CASE_A}`, `case:${CASE_B}`]);
    expect(onReorderCases).toHaveBeenCalledExactlyOnceWith({ clientId: CLIENT_ID, caseIds: [CASE_C, CASE_A, CASE_B] });
    expect(status().textContent).toBe(fill(dict.configurator.file.projectMoved, { code: "LUM-2025-01", n: 1, total: 3 }));
    // Every format at once.
    fireEvent.click(within(header()).getByRole("button", { name: new RegExp(dict.configurator.formats.carosello_1_1), hidden: true }));
    await flush();
    expect(caseGroups()).toEqual([`case:${CASE_C}`, `case:${CASE_A}`, `case:${CASE_B}`]);
    // A client setting: no page is saved.
    expect(onSaveCase).not.toHaveBeenCalled();
    expect(onSaveIntro).not.toHaveBeenCalled();
  });

  it("a row dragged down lands after the row it's dropped on", async () => {
    const onReorderCases = vi.fn<Reorder>(reorderedOk);
    setup({ cases: threeCases(), onReorderCases });
    await flush();
    await drag(CASE_A, CASE_B);
    expect(rows()).toEqual([`case:${CASE_B}`, `case:${CASE_A}`, `case:${CASE_C}`]);
    expect(onReorderCases).toHaveBeenCalledWith({ clientId: CLIENT_ID, caseIds: [CASE_B, CASE_A, CASE_C] });
  });

  it("Alt+↑ / Alt+↓ on a focused row moves it one place, announced and saved; the row keeps the focus", async () => {
    const onReorderCases = vi.fn<Reorder>(reorderedOk);
    setup({ cases: threeCases(), onReorderCases });
    await flush();
    expect(row(CASE_B).getAttribute("aria-keyshortcuts")).toBe("Alt+ArrowUp Alt+ArrowDown");
    row(CASE_B).focus();
    fireEvent.keyDown(row(CASE_B), { key: "ArrowUp", altKey: true });
    await flush();
    expect(rows()).toEqual([`case:${CASE_B}`, `case:${CASE_A}`, `case:${CASE_C}`]);
    expect(caseGroups()).toEqual([`case:${CASE_B}`, `case:${CASE_A}`, `case:${CASE_C}`]);
    expect(status().textContent).toBe(fill(dict.configurator.file.projectMoved, { code: "LUM-2026-01", n: 1, total: 3 }));
    expect(onReorderCases).toHaveBeenLastCalledWith({ clientId: CLIENT_ID, caseIds: [CASE_B, CASE_A, CASE_C] });
    expect(document.activeElement).toBe(row(CASE_B));
    // At the top it goes no further; Alt+↓ moves it back down.
    fireEvent.keyDown(row(CASE_B), { key: "ArrowUp", altKey: true });
    await flush();
    expect(onReorderCases).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(row(CASE_B), { key: "ArrowDown", altKey: true });
    await flush();
    expect(rows()).toEqual([`case:${CASE_A}`, `case:${CASE_B}`, `case:${CASE_C}`]);
    expect(onReorderCases).toHaveBeenLastCalledWith({ clientId: CLIENT_ID, caseIds: [CASE_A, CASE_B, CASE_C] });
    // A plain arrow is not a move.
    fireEvent.keyDown(row(CASE_B), { key: "ArrowDown" });
    await flush();
    expect(onReorderCases).toHaveBeenCalledTimes(2);
  });

  it("a failed save puts the previous order back and says so", async () => {
    const onReorderCases = vi.fn<Reorder>(async () => ({ ok: false, status: 500, error: { code: "CLIENT_WRITE_FAILED", message: "m" } }));
    setup({ cases: threeCases(), onReorderCases });
    await flush();
    await drag(CASE_C, CASE_A);
    expect(onReorderCases).toHaveBeenCalledTimes(1);
    expect(rows()).toEqual([`case:${CASE_A}`, `case:${CASE_B}`, `case:${CASE_C}`]);
    expect(caseGroups()).toEqual([`case:${CASE_A}`, `case:${CASE_B}`, `case:${CASE_C}`]);
    expect(status().textContent).toBe(dict.configurator.file.reorderFailed);
  });

  it("a save that throws puts back the order last saved, not the one before it", async () => {
    let fail = false;
    const onReorderCases = vi.fn<Reorder>(async (input) => {
      if (fail) throw new Error("offline");
      return reorderedOk(input);
    });
    setup({ cases: threeCases(), onReorderCases });
    await flush();
    await drag(CASE_C, CASE_A);
    fail = true;
    await drag(CASE_B, CASE_C);
    expect(rows()).toEqual([`case:${CASE_C}`, `case:${CASE_A}`, `case:${CASE_B}`]);
    expect(status().textContent).toBe(dict.configurator.file.reorderFailed);
  });

  it("⌘Z doesn't undo a reorder: it undoes the last page edit only", async () => {
    const onReorderCases = vi.fn<Reorder>(reorderedOk);
    const { file } = setup({ cases: threeCases(), onReorderCases });
    await flush();
    const introText = ownText(file.intro!.formats.presentazione_16_9[0]!);
    await type("client_intro|intro", introText.id, "Intro cambiata");
    await drag(CASE_C, CASE_A);
    fireEvent.keyDown(document.body, { key: "z", metaKey: true });
    await flush();
    expect(shownText("client_intro|intro", introText.id)).toBe(introText.text);
    expect(rows()).toEqual([`case:${CASE_C}`, `case:${CASE_A}`, `case:${CASE_B}`]);
    fireEvent.keyDown(document.body, { key: "z", metaKey: true });
    await flush();
    expect(rows()).toEqual([`case:${CASE_C}`, `case:${CASE_A}`, `case:${CASE_B}`]);
  });

  it("an edit after a reorder still saves to the case it was made in", async () => {
    const onReorderCases = vi.fn<Reorder>(reorderedOk);
    const { file, onSaveCase } = setup({ cases: threeCases(), onReorderCases });
    await flush();
    await drag(CASE_C, CASE_A);
    const text = ownText(file.cases[2]!.formats.presentazione_16_9.find((p) => p.pageKey === "content")!);
    await type(`case:${CASE_C}|content`, text.id, "C cambiata");
    expect(vi.mocked(onSaveCase).mock.calls.at(-1)![0]).toMatchObject({ caseId: CASE_C });
  });

  it("a save keeps the saved cases the file doesn't show (a read that failed) in their places", async () => {
    const HIDDEN = "aaaaaaaa-0000-4000-8000-0000000000ff";
    const onReorderCases = vi.fn<Reorder>(reorderedOk);
    setup({ cases: threeCases(), onReorderCases, caseOrder: [CASE_A, HIDDEN, CASE_B, CASE_C] });
    await flush();
    await drag(CASE_C, CASE_A);
    expect(onReorderCases).toHaveBeenLastCalledWith({ clientId: CLIENT_ID, caseIds: [CASE_C, HIDDEN, CASE_A, CASE_B] });
    // The next save starts from what the last one kept.
    await drag(CASE_B, CASE_C);
    expect(onReorderCases).toHaveBeenLastCalledWith({ clientId: CLIENT_ID, caseIds: [CASE_B, HIDDEN, CASE_C, CASE_A] });
  });

  it("two fast moves save strictly one after the other, even when the first save answers late", async () => {
    let release: () => void = () => {};
    const calls: string[][] = [];
    let open = 0;
    let overlap = false;
    const onReorderCases = vi.fn<Reorder>(async (input) => {
      calls.push(input.caseIds);
      open += 1;
      if (open > 1) overlap = true;
      if (calls.length === 1) await new Promise<void>((resolve) => (release = resolve));
      open -= 1;
      return reorderedOk(input);
    });
    setup({ cases: threeCases(), onReorderCases });
    await flush();
    await drag(CASE_C, CASE_A);
    await drag(CASE_B, CASE_C);
    expect(calls).toHaveLength(1);
    await act(async () => release());
    await flush();
    expect(calls).toEqual([
      [CASE_C, CASE_A, CASE_B],
      [CASE_B, CASE_C, CASE_A],
    ]);
    expect(overlap).toBe(false);
    expect(rows()).toEqual([`case:${CASE_B}`, `case:${CASE_C}`, `case:${CASE_A}`]);
  });

  it.each(["INVALID_INPUT", "CLIENT_NOT_FOUND"])("a save refused with %s (a case gone meanwhile) says so and loads the page afresh", async (code) => {
    const reload = vi.fn();
    vi.spyOn(window, "location", "get").mockReturnValue({ ...window.location, reload } as Location);
    const onReorderCases = vi.fn<Reorder>(async () => ({ ok: false, status: 400, error: { code, message: "m" } }));
    setup({ cases: threeCases(), onReorderCases });
    await flush();
    await drag(CASE_C, CASE_A);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(status().textContent).toBe(dict.configurator.file.orderStale);
    vi.restoreAllMocks();
  });

  it("after a failed keyboard move, the row is back in place and keeps the focus", async () => {
    const onReorderCases = vi.fn<Reorder>(async () => ({ ok: false, status: 500, error: { code: "CLIENT_WRITE_FAILED", message: "m" } }));
    setup({ cases: threeCases(), onReorderCases });
    await flush();
    row(CASE_B).focus();
    fireEvent.keyDown(row(CASE_B), { key: "ArrowUp", altKey: true });
    await flush();
    expect(rows()).toEqual([`case:${CASE_A}`, `case:${CASE_B}`, `case:${CASE_C}`]);
    expect(status().textContent).toBe(dict.configurator.file.reorderFailed);
    expect(document.activeElement).toBe(row(CASE_B));
  });

  it("shows every row with no Cerca on Pagine (owner, 2026-12-02), each one movable", async () => {
    const onReorderCases = vi.fn<Reorder>(reorderedOk);
    setup({ cases: threeCases(), onReorderCases });
    await flush();
    expect(within(rightPanel()).queryByRole("searchbox", { hidden: true })).toBeNull();
    expect(rows()).toHaveLength(3);
    expect(row(CASE_B).getAttribute("draggable")).toBe("true");
    expect(document.getElementById(row(CASE_B).getAttribute("aria-describedby")!)!.textContent).toBe(dict.configurator.file.projectMove);
  });

  it("without the order's save (a role that can't reorder), rows don't drag and Alt+↑ does nothing", async () => {
    setup({ cases: threeCases() });
    await flush();
    expect(row(CASE_B).getAttribute("draggable")).toBeNull();
    expect(row(CASE_B).getAttribute("aria-keyshortcuts")).toBeNull();
    fireEvent.keyDown(row(CASE_B), { key: "ArrowUp", altKey: true });
    await drag(CASE_C, CASE_A);
    expect(rows()).toEqual([`case:${CASE_A}`, `case:${CASE_B}`, `case:${CASE_C}`]);
  });
});

describe("Media removal in the client's file (owner 2026-12-04)", () => {
  const r = dict.configurator.media.remove;
  const openMedia = () => fireEvent.click(within(rightPanel()).getByRole("button", { name: dict.configurator.tabs.media, hidden: true }));
  const bin = () => within(rightPanel()).getByRole("button", { name: fill(r.label, { name: "client.jpg" }), hidden: true });
  const dialog = () => document.querySelector<HTMLDialogElement>("dialog[open]");
  const refs = (input: SaveInput) => pageAssetIds(Object.values(input.doc.formats).map((f) => f.pages));
  /** `formats` with `pageKey`'s Presentazione page showing the client's image as its background. */
  function withImage(formats: FilePartData["formats"], pageKey: string): Record<FormatId, Page[]> {
    const next = structuredClone(formats) as Record<FormatId, Page[]>;
    next.presentazione_16_9.find((p) => p.pageKey === pageKey)!.background = { kind: "image", assetId: CLIENT_IMAGE };
    return next;
  }

  it("a client image on the intro's and an editable case's pages: asked first, then gone from every part, and ⌘Z doesn't bring it back", async () => {
    clientActions.removeClientMaterial.mockResolvedValue({ ok: true, value: undefined });
    const intro = introPart();
    intro.formats = withImage(intro.formats, intro.formats.presentazione_16_9[0]!.pageKey);
    const caseA = casePart(CASE_A, "Rebrand", "LUM-2026-02", A_IMAGE);
    caseA.formats = withImage(caseA.formats, "content");
    const { onSaveIntro, onSaveCase, file } = setup({ intro, cases: [caseA, casePart(CASE_B, "Showroom", "LUM-2026-01", B_IMAGE)], mediaRemoval: { minImages: 1 } });
    await flush();
    // An edit first: the intro's undo step holds the image.
    const text = ownText(file.intro!.formats.presentazione_16_9[0]!);
    await type("client_intro|intro", text.id, "Chi è davvero");
    await debounce();

    openMedia();
    fireEvent.click(bin());
    expect(dialog()?.textContent).toContain(r.onPage);
    fireEvent.click(within(dialog()!).getByRole("button", { name: r.confirm, hidden: true }));
    await flush();
    await debounce();
    expect(clientActions.removeClientMaterial).toHaveBeenCalledWith({ clientId: CLIENT_ID, assetId: CLIENT_IMAGE });
    const lastIntro = () => vi.mocked(onSaveIntro).mock.calls.at(-1)![0];
    const lastCaseA = () => vi.mocked(onSaveCase).mock.calls.filter(([input]) => "caseId" in input && input.caseId === CASE_A).at(-1)![0];
    expect(refs(lastIntro()).has(CLIENT_IMAGE)).toBe(false);
    expect(refs(lastCaseA()).has(CLIENT_IMAGE)).toBe(false);

    fireEvent.keyDown(document.body, { key: "z", metaKey: true });
    await flush();
    await debounce();
    expect(JSON.stringify(lastIntro().doc)).not.toContain("Chi è davvero");
    expect(refs(lastIntro()).has(CLIENT_IMAGE)).toBe(false);
  });

  it("a client image on a read-only case's page is refused with a message, and nothing is deleted", async () => {
    const caseA = casePart(CASE_A, "Rebrand", "LUM-2026-02", A_IMAGE, { revision: { id: "aaaaaaaa-1111-4000-8000-000000000001", version: 2, editable: false, kind: "case_history", fork: false } });
    caseA.formats = withImage(caseA.formats, "content");
    setup({ cases: [caseA], mediaRemoval: { minImages: 1 } });
    await flush();
    openMedia();
    fireEvent.click(bin());
    await flush();
    expect(dialog()).toBeNull();
    expect(status().textContent).toBe(r.locked);
    expect(clientActions.removeClientMaterial).not.toHaveBeenCalled();
  });
});
