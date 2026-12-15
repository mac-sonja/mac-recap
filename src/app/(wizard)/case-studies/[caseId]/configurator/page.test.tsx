import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { it as dict } from "@/shared/i18n/it";
import type { ShellActor } from "@/app/_lib/surface";
import type { CaseClientInfo, CaseStudy, CaseStudyRevision, ClientDetail } from "@/modules/case-study";
import { randomUUID } from "node:crypto";
import { buildTestDraft, caseHistoryV2 } from "@/modules/generation";
import type { DetailsForm, ListedAsset, RenditionLink } from "@/modules/material";
import { FORMAT_IDS } from "@/modules/rendering";
import { err, ok, type Result } from "@/shared/result";
import { generatedTextsOf, type GeneratedTexts } from "../../../_components/configurator/default-pages";

const requireSurface = vi.fn<(action: string) => Promise<ShellActor | null>>();
const get = vi.fn<(id: unknown) => Promise<Result<CaseStudy>>>();
const getEditableRevision = vi.fn<(subject: unknown) => Promise<Result<CaseStudyRevision | null>>>();
const getClientInfoForCase = vi.fn<(id: unknown) => Promise<Result<CaseClientInfo>>>();
const getClient = vi.fn<(id: unknown) => Promise<Result<ClientDetail>>>();
const getDetailsForm = vi.fn<(input: unknown) => Promise<Result<DetailsForm>>>();
const listAssets = vi.fn<(input: unknown) => Promise<Result<ListedAsset[]>>>();
const getRendition = vi.fn<(assetId: unknown, spec: unknown) => Promise<Result<RenditionLink>>>();
const getClientRendition = vi.fn<(assetId: unknown, spec: unknown) => Promise<Result<RenditionLink>>>();

vi.mock("next/navigation", () => ({
  redirect: vi.fn((path: string) => {
    throw new Error(`REDIRECT ${path}`);
  }),
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("./actions", () => ({
  saveRevisionDoc: vi.fn(),
  getRenderAssets: vi.fn(),
  approveCase: vi.fn(),
  forkCaseHead: vi.fn(),
  updateApprovedVersion: vi.fn(),
  discardCaseChanges: vi.fn(),
  updateCaseFields: vi.fn(),
  renameCase: vi.fn(),
  saveCaseResults: vi.fn(),
  saveCaseTestimonial: vi.fn(),
  saveCaseTitle: vi.fn(),
}));
// The field saves (Story 4.3d) are the client's and the case's own actions.
vi.mock("@/app/(tool)/clients/actions", () => ({
  updateClient: vi.fn(),
  addClientSector: vi.fn(),
  requestClientLogoUpload: vi.fn(),
  confirmClientLogoUpload: vi.fn(),
}));
vi.mock("@/app/(tool)/case-studies/actions", () => ({
  listAssets: vi.fn(),
  presignAssetUpload: vi.fn(),
  confirmAssetUpload: vi.fn(),
  setAssetFavourite: vi.fn(),
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (name: string) => (name === "mac-theme" ? { value: "dark" } : undefined) }) }));
vi.mock("@/app/_lib/surface", () => ({ requireSurface: (action: string) => requireSurface(action) }));
vi.mock("@/modules/case-study", async () => ({
  // The constants the client's limits and the year and services read (Story 4.3d).
  ...(await vi.importActual<typeof import("@/modules/case-study/domain/case-study")>("@/modules/case-study/domain/case-study")),
  // The pure walker the image pool reads (Story 4.4c).
  referencedAssetIds: (await vi.importActual<typeof import("@/modules/case-study")>("@/modules/case-study")).referencedAssetIds,
  listClientSectors: () => listClientSectors(),
  get: (id: unknown) => get(id),
  getEditableRevision: (subject: unknown) => getEditableRevision(subject),
  getClientInfoForCase: (id: unknown) => getClientInfoForCase(id),
  getClient: (id: unknown) => getClient(id),
  listClientMaterial: () => listClientMaterial(),
}));
const listClientMaterial = vi.fn(async (): Promise<unknown> => ({ ok: true, value: [{ id: "cccccccc-0000-4000-8000-000000000001", fileName: "logo.png" }] }));
const SECTORS = [
  { key: "illuminazione", label: "Illuminazione" },
  { key: "moda", label: "Moda" },
];
const listClientSectors = vi.fn(async (): Promise<unknown> => ({ ok: true, value: SECTORS }));
/** The props the page gives the configurator (Story 4.4c's Pagine di default inputs). */
const configuratorProps = vi.fn<(props: Record<string, unknown>) => void>();
vi.mock("../../../_components/configurator/configurator", async () => {
  const actual = await vi.importActual<typeof import("../../../_components/configurator/configurator")>("../../../_components/configurator/configurator");
  return {
    Configurator: (props: Parameters<typeof actual.Configurator>[0]) => {
      configuratorProps(props as unknown as Record<string, unknown>);
      return actual.Configurator(props);
    },
  };
});
vi.mock("@/modules/material", async () => ({
  ...(await vi.importActual<typeof import("@/modules/material/domain/files")>("@/modules/material/domain/files")),
  getDetailsForm: (input: unknown) => getDetailsForm(input),
  listAssets: (input: unknown) => listAssets(input),
  getRendition: (assetId: unknown, spec: unknown) => getRendition(assetId, spec),
  getClientRendition: (assetId: unknown, spec: unknown) => getClientRendition(assetId, spec),
  getVideoOriginal: async () => ({ ok: false as const, error: { code: "NOT_FOUND", message: "No such file." } }),
  getClientVideoOriginal: async () => ({ ok: false as const, error: { code: "NOT_FOUND", message: "No such file." } }),
}));

const { default: ConfiguratorPage } = await import("./page");
const { approveCase, getRenderAssets, renameCase, updateCaseFields, saveCaseResults, saveCaseTestimonial, saveCaseTitle } = await import("./actions");
const clientActions = await import("@/app/(tool)/clients/actions");

const ID = "aaaaaaaa-0000-4000-8000-000000000001";
const CLIENT_ID = "cccccccc-0000-4000-8000-000000000001";
const IMAGE = "bbbbbbbb-0000-4000-8000-000000000001";
const PENDING = "bbbbbbbb-0000-4000-8000-000000000002";
const VIDEO = "bbbbbbbb-0000-4000-8000-000000000003";

const shell: ShellActor = {
  actor: { id: "00000000-0000-4000-8000-000000000002", email: "dev@example.it", displayName: "Dev", role: "owner_designer" },
  landing: "/case-studies",
};

const inReview: CaseStudy = {
  id: ID,
  code: "LUM-2026-01",
  number: 1,
  name: "Rebrand Lumen 2026",
  client: { id: CLIENT_ID, name: "Lumen Srl", code: "LUM" },
  year: 2026,
  locale: "it",
  businessLines: ["branding", "web_design"],
  status: "in_review",
  projectOrderRef: null,
  headRevisionId: "dddddddd-0000-4000-8000-000000000001",
  approvedRevisionId: null,
  headVersion: 7,
  createdBy: "00000000-0000-4000-8000-000000000002",
  createdAt: "2026-10-14T10:00:00+00:00",
  updatedAt: "2026-10-14T10:00:00+00:00",
  deletedAt: null,
};

const revision: CaseStudyRevision = {
  id: "dddddddd-0000-4000-8000-000000000001",
  caseId: ID,
  clientIntroId: null,
  status: "working",
  version: 1,
  generatedDoc: caseHistoryV2(FORMAT_IDS),
  doc: caseHistoryV2(FORMAT_IDS),
  manifest: {} as CaseStudyRevision["manifest"],
  model: null,
  fellBack: false,
  promptVersion: null,
  schemaVersion: 2,
  createdBy: "00000000-0000-4000-8000-000000000002",
  createdAt: "2026-10-14T10:00:00+00:00",
  updatedAt: "2026-10-14T10:00:00+00:00",
};

const info: CaseClientInfo = {
  clientId: CLIENT_ID,
  name: "Lumen Srl",
  industry: { key: "illuminazione", label: "Illuminazione" },
  description: "Lampade di design.",
  logoId: null,
  brief: { context: "", solution: "", results: [], testimonialQuote: "", testimonialAuthor: "" },
};

const form: DetailsForm = {
  title: "",
  context: "",
  solution: "",
  results: [{ label: "richieste dal sito", value: "+38%" }],
  testimonialQuote: "Finalmente.",
  testimonialAuthor: "Giulia R.",
};

const listed = (id: string, kind: ListedAsset["kind"]): ListedAsset => ({
  id,
  kind,
  originalFileName: `${id}.bin`,
  contentType: kind === "video" ? "video/mp4" : "image/png",
  sizeBytes: 1000,
  createdAt: "2026-10-14T10:00:00+00:00",
  isFavourite: false,
  thumbnailUrl: null,
  thumbnailPending: false,
});

/** `doc` with the first block of every format's first page showing `assetId` as a video. */
function withVideo(doc: CaseStudyRevision["doc"], assetId: string): CaseStudyRevision["doc"] {
  const copy = structuredClone(doc);
  for (const entry of Object.values(copy.formats)) {
    const block = entry.pages[0]?.blocks[0];
    if (block !== undefined) block.elements = [{ elementId: "eeeeeeee-0000-4000-8000-000000000001", type: "video", assetId, fit: "fill" }];
  }
  return copy;
}

const link = (url: string): Result<RenditionLink> => ok({ url, width: 100, height: 100, contentType: "image/webp" });

const render = async (caseId = ID) => renderToStaticMarkup(await ConfiguratorPage({ params: Promise.resolve({ caseId }) }));

beforeEach(() => {
  for (const fn of [requireSurface, get, getEditableRevision, getClientInfoForCase, getClient, getDetailsForm, listAssets, getRendition, getClientRendition]) fn.mockReset();
  getClientRendition.mockResolvedValue(err({ code: "RENDITION_NOT_READY", message: "Not ready." }));
  requireSurface.mockResolvedValue(shell);
  get.mockResolvedValue(ok(inReview));
  getEditableRevision.mockResolvedValue(ok(revision));
  getClientInfoForCase.mockResolvedValue(ok(info));
  getClient.mockResolvedValue(ok({ id: CLIENT_ID, name: "Lumen Srl", code: "LUM", industry: "illuminazione", description: "", logoId: null, brief: info.brief, logoUrl: "https://cdn.test/logo.png" }));
  getDetailsForm.mockResolvedValue(ok(form));
  listAssets.mockResolvedValue(ok([listed(IMAGE, "image"), listed(PENDING, "image"), listed(VIDEO, "video")]));
  getRendition.mockImplementation(async (assetId, spec) => {
    if (assetId === PENDING) return err({ code: "RENDITION_NOT_READY", message: "Not ready." });
    if (assetId === VIDEO && spec === "video.poster") return err({ code: "RENDITION_NOT_READY", message: "Not ready." });
    return link(`https://cdn.test/${String(assetId)}/${String(spec)}`);
  });
});

describe("ConfiguratorPage", () => {
  it("gives Pagine di default the generated texts (not the edited ones) and the case's images the revision uses", async () => {
    const generatedDoc = buildTestDraft({ images: [IMAGE], assetIds: [IMAGE], form: { context: "", solution: "", results: [], testimonialQuote: "" }, newId: randomUUID });
    getEditableRevision.mockResolvedValue(ok({ ...revision, generatedDoc, doc: caseHistoryV2(FORMAT_IDS) }));
    configuratorProps.mockClear();
    await render();
    const props = configuratorProps.mock.calls.at(-1)![0];
    expect(props.generatedTexts).toEqual(generatedTextsOf(generatedDoc));
    expect((props.generatedTexts as GeneratedTexts).presentazione_16_9?.subtitle?.text).toContain("Sottotitolo del progetto");
    expect(props.images).toEqual([IMAGE]);

    getEditableRevision.mockResolvedValue(ok(null));
    configuratorProps.mockClear();
    await render();
    expect(configuratorProps.mock.calls.at(-1)![0]).toMatchObject({ generatedTexts: {}, images: [] });
  });


  it("gives the Media tab the case's images and videos and the upload rules for images and videos (Story 4.5a)", async () => {
    listAssets.mockResolvedValue(ok([listed(IMAGE, "image"), { ...listed(PENDING, "image"), kind: "document", contentType: "application/pdf" }, listed(VIDEO, "video")]));
    configuratorProps.mockClear();
    await render();
    const props = configuratorProps.mock.calls.at(-1)![0];
    expect((props.media as ListedAsset[]).map((file) => file.id)).toEqual([IMAGE, VIDEO]);
    // No file cap on a case (owner 2026-12-11).
    expect(props.mediaRules).toEqual({
      maxFileBytes: 50 * 1024 * 1024,
      contentTypes: ["image/jpeg", "image/png", "image/webp", "video/mp4", "video/quicktime"],
    });
    // Story 4.5b: files uploaded later get their render assets through this action.
    expect(props.onRenderAssets).toBe(getRenderAssets);
    // Story 4.8: Approva's action, the head version and the client's files.
    expect(props.onApprove).toBe(approveCase);
    expect(props.headVersion).toBe(7);
    expect(props.clientFiles).toEqual([{ id: "cccccccc-0000-4000-8000-000000000001", name: "logo.png" }]);
  });

  it("offers the Media tab's bin for a role that may upload, and none for one that may not (owner 2026-12-04)", async () => {
    configuratorProps.mockClear();
    await render();
    expect(configuratorProps.mock.calls.at(-1)![0].mediaRemoval).toEqual({});
    requireSurface.mockResolvedValue({ ...shell, actor: { ...shell.actor, role: "account_sales_social" } });
    configuratorProps.mockClear();
    await render();
    expect(configuratorProps.mock.calls.at(-1)![0].mediaRemoval).toBeUndefined();
  });

  it("passes the rename action in both statuses for a role that may fill details, and none for one that may not (owner 2026-12-04)", async () => {
    configuratorProps.mockClear();
    const html = await render();
    expect(configuratorProps.mock.calls.at(-1)![0].onRename).toBe(renameCase);
    expect(html).toContain(`title="${dict.configurator.rename.hint}"`);
    get.mockResolvedValue(ok({ ...inReview, status: "approved", approvedRevisionId: revision.id }));
    getEditableRevision.mockResolvedValue(ok({ ...revision, status: "approved" }));
    configuratorProps.mockClear();
    await render();
    expect(configuratorProps.mock.calls.at(-1)![0].onRename).toBe(renameCase);
    requireSurface.mockResolvedValue({ ...shell, actor: { ...shell.actor, role: "account_sales_social" } });
    configuratorProps.mockClear();
    const plain = await render();
    expect(configuratorProps.mock.calls.at(-1)![0].onRename).toBeUndefined();
    expect(plain).not.toContain(dict.configurator.rename.hint);
  });

  it("gives the field edits the stored fields, the sector list, the limits and the client's and case's own saves (Story 4.3d)", async () => {
    configuratorProps.mockClear();
    await render();
    const props = configuratorProps.mock.calls.at(-1)![0];
    expect(props.fields).toEqual({
      client: { id: CLIENT_ID, name: "Lumen Srl", industry: "illuminazione", description: "Lampade di design.", logoId: null },
      case: {
        title: "",
        year: 2026,
        businessLines: ["branding", "web_design"],
        results: [{ label: "richieste dal sito", value: "+38%" }],
        testimonial: { quote: "Finalmente.", author: "Giulia R." },
      },
    });
    expect(props.fieldOptions).toMatchObject({
      sectors: SECTORS,
      years: { min: 1900, max: 2100 },
      businessLines: ["branding", "social_media", "video", "web_design", "advertising", "eventi", "sviluppo", "campagna_comunicazione", "editorial_design", "report", "ux_ui_design", "app", "fotografia", "packaging_design"],
      limits: expect.objectContaining({ nameMax: 120, resultValueMax: 20, resultLabelMax: 80 }),
    });
    expect(props.fieldActions).toEqual({
      updateClient: clientActions.updateClient,
      addClientSector: clientActions.addClientSector,
      updateCaseFields,
      // The configurator's own: they refuse a case no longer Da approvare.
      saveCaseResults,
      saveCaseTestimonial,
      saveCaseTitle,
    });
  });

  it("still opens when the sector list can't be read: the client's own sector stays", async () => {
    listClientSectors.mockResolvedValueOnce({ ok: false, error: { code: "CLIENT_SECTOR_LOOKUP_FAILED", message: "down" } });
    configuratorProps.mockClear();
    await render();
    expect((configuratorProps.mock.calls.at(-1)![0].fieldOptions as { sectors: unknown }).sectors).toEqual([{ key: "illuminazione", label: "Illuminazione" }]);
  });

  it("gives the Media tab the client's images and videos, drawn from the client renditions (Story 4.5c-2)", async () => {
    const C_IMAGE = "cccccccc-0000-4000-8000-000000000011";
    const C_VIDEO = "cccccccc-0000-4000-8000-000000000012";
    const C_PDF = "cccccccc-0000-4000-8000-000000000013";
    const clientFile = (id: string, kind: string, contentType: string, fileName: string, thumbnailUrl: string | null) => ({
      id,
      clientId: CLIENT_ID,
      position: 1,
      fileName,
      kind,
      contentType,
      sizeBytes: 10,
      width: null,
      height: null,
      createdAt: "2026-10-19T10:00:00+00:00",
      thumbnailUrl,
    });
    listClientMaterial.mockResolvedValueOnce({
      ok: true,
      value: [
        clientFile(C_IMAGE, "image", "image/jpeg", "Vetrina.jpg", "https://cdn.test/original.jpg"),
        clientFile(C_PDF, "document", "application/pdf", "brief.pdf", null),
        clientFile(C_VIDEO, "video", "video/mp4", "Spot.mp4", null),
      ],
    });
    getClientRendition.mockImplementation(async (assetId, spec) => link(`https://cdn.test/client/${String(assetId)}/${String(spec)}`));
    configuratorProps.mockClear();
    await render();
    const props = configuratorProps.mock.calls.at(-1)![0];
    expect(getClientRendition.mock.calls.map(([id, spec]) => `${String(id)}:${String(spec)}`).sort()).toEqual(
      [`${C_IMAGE}:image.display`, `${C_VIDEO}:video.display`, `${C_VIDEO}:video.poster`].sort(),
    );
    expect(getRendition.mock.calls.some(([id]) => String(id).startsWith("cccccccc"))).toBe(false);
    expect((props.clientMedia as ListedAsset[]).map((f) => [f.id, f.kind, f.originalFileName, f.isFavourite, f.thumbnailUrl])).toEqual([
      [C_IMAGE, "image", "Vetrina.jpg", false, `https://cdn.test/client/${C_IMAGE}/image.display`],
      [C_VIDEO, "video", "Spot.mp4", false, `https://cdn.test/client/${C_VIDEO}/video.poster`],
    ]);
    const assets = props.assets as Record<string, { url: string; kind: string; posterUrl?: string }>;
    expect(assets[C_IMAGE]).toEqual({ url: `https://cdn.test/client/${C_IMAGE}/image.display`, kind: "image" });
    expect(assets[C_VIDEO]).toEqual({ url: `https://cdn.test/client/${C_VIDEO}/video.display`, kind: "video", posterUrl: `https://cdn.test/client/${C_VIDEO}/video.poster` });
    expect(assets[IMAGE]).toBeDefined();
    // Every client file still counts as present, the PDF included.
    expect((props.clientFiles as { id: string }[]).map((f) => f.id)).toEqual([C_IMAGE, C_PDF, C_VIDEO]);
  });

  it("reads client renditions one file at a time: one that fails is left undrawn, the others still draw (Story 4.5c-2)", async () => {
    const C_IMAGE = "cccccccc-0000-4000-8000-000000000011";
    const C_OTHER = "cccccccc-0000-4000-8000-000000000012";
    const file = (id: string, fileName: string) => ({
      id,
      clientId: CLIENT_ID,
      position: 1,
      fileName,
      kind: "image",
      contentType: "image/jpeg",
      sizeBytes: 10,
      width: 2400,
      height: 1600,
      createdAt: "t",
      thumbnailUrl: "https://cdn.test/original.jpg",
    });
    listClientMaterial.mockResolvedValueOnce({ ok: true, value: [file(C_IMAGE, "Vetrina.jpg"), file(C_OTHER, "Banco.jpg")] });
    getClientRendition.mockImplementation(async (assetId, spec) =>
      assetId === C_IMAGE ? err({ code: "STORAGE_FAILED", message: "down" }) : link(`https://cdn.test/client/${String(assetId)}/${String(spec)}`),
    );
    const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    configuratorProps.mockClear();
    try {
      await render();
      const line = write.mock.calls.map((c) => String(c[0])).find((l) => l.includes("client rendition not read"));
      expect(JSON.parse(line!)).toMatchObject({ clientId: CLIENT_ID });
      expect(line).not.toContain("https://");
    } finally {
      write.mockRestore();
    }
    const props = configuratorProps.mock.calls.at(-1)![0];
    expect((props.clientMedia as ListedAsset[]).map((f) => [f.id, f.thumbnailUrl])).toEqual([
      [C_IMAGE, "https://cdn.test/original.jpg"],
      [C_OTHER, `https://cdn.test/client/${C_OTHER}/image.display`],
    ]);
    const assets = props.assets as Record<string, unknown>;
    expect(assets[C_IMAGE]).toBeUndefined();
    expect(assets[C_OTHER]).toEqual({ url: `https://cdn.test/client/${C_OTHER}/image.display`, kind: "image" });
  });

  it("still opens when the client's files can't be read: none count as present (Story 4.8)", async () => {
    listClientMaterial.mockResolvedValueOnce({ ok: false, error: { code: "CLIENT_ASSET_LOOKUP_FAILED", message: "down" } });
    configuratorProps.mockClear();
    await render();
    expect(configuratorProps.mock.calls.at(-1)![0].clientFiles).toEqual([]);
  });

  it("guards the surface with `edit` and reads the case's editable revision", async () => {
    const html = await render();
    expect(requireSurface).toHaveBeenCalledWith("edit");
    expect(getEditableRevision).toHaveBeenCalledWith({ kind: "case", id: ID });
    expect(getDetailsForm).toHaveBeenCalledWith({ caseId: ID });
    expect(getClient).toHaveBeenCalledWith(CLIENT_ID);
    // The frame: back, name, badge (no code, owner 2026-12-02), the format switch, the panels and the larger-screen message.
    expect(html).toContain('aria-label="Torna alle case history"');
    expect(html).toContain("Rebrand Lumen 2026");
    expect(html).not.toContain("LUM-2026-01");
    expect(html).toContain('data-status="in_review"');
    expect(html).toContain("Il configuratore ha bisogno di uno schermo più grande.");
    expect(html).toContain('aria-label="Proprietà"');
    expect(html).toContain('aria-label="Pagine e media"');
    expect(html).not.toContain("Bozza di prova");
    // The theme switch reads the cookie.
    expect(html).toMatch(/aria-checked="true"[^>]*aria-label="Scuro"/);
  });

  it("draws the revision's pages with the renderer, labelled and grouped", async () => {
    const html = await render();
    expect(html).toContain('data-template="mac-case@1"');
    expect(html).toMatch(/data-canvas-page="[^"]+"/);
    expect(html).toContain('<span class="truncate" aria-hidden="true">2</span>');
  });

  it("gives the renderer only ready renditions: an image's display, a video's display without its missing poster", async () => {
    getEditableRevision.mockResolvedValue(ok(null));
    const html = await render();
    expect(getRendition).toHaveBeenCalledWith(IMAGE, "image.display");
    expect(getRendition).toHaveBeenCalledWith(VIDEO, "video.display");
    expect(getRendition).toHaveBeenCalledWith(VIDEO, "video.poster");
    expect(html).toContain(`https://cdn.test/${IMAGE}/image.display`);
    expect(html).not.toContain(`${PENDING}/`);
  });

  it("gives a video its ready poster", async () => {
    listAssets.mockResolvedValue(ok([listed(VIDEO, "video")]));
    getRendition.mockImplementation(async (assetId, spec) => link(`https://cdn.test/${String(assetId)}/${String(spec)}`));
    getEditableRevision.mockResolvedValue(ok({ ...revision, doc: withVideo(revision.doc, VIDEO) }));
    const html = await render();
    expect(html).toContain(`src="https://cdn.test/${VIDEO}/video.display"`);
    expect(html).toContain(`poster="https://cdn.test/${VIDEO}/video.poster"`);
  });

  it("leaves out an asset whose rendition is NOT_FOUND and still renders the page", async () => {
    getEditableRevision.mockResolvedValue(ok(null));
    getRendition.mockImplementation(async (assetId, spec) =>
      assetId === IMAGE ? err({ code: "NOT_FOUND", message: "Gone." }) : link(`https://cdn.test/${String(assetId)}/${String(spec)}`),
    );
    const html = await render();
    expect(html).toContain('data-template="mac-case@1"');
    expect(html).not.toContain(`${IMAGE}/`);
  });

  it("shows the client's logo from getClient", async () => {
    const html = await render();
    expect(html).toContain("https://cdn.test/logo.png");
  });

  it("shows the template's starter pages and the Bozza di prova note when the case has no revision", async () => {
    getEditableRevision.mockResolvedValue(ok(null));
    const html = await render();
    expect(html).toContain("Bozza di prova");
    // Presentazione's starter pages, grouped Intro, Output, Risultati, numbered from 1 with no MAC page (owner 2026-12-14); labels show the number only.
    for (const key of ["intro", "content", "results"]) expect(html).toContain(`data-canvas-page="${key}"`);
    expect(html).toContain('<span class="truncate" aria-hidden="true">3</span>');
    expect(html).not.toContain("data-brand-page");
    // The bound values: the client's sector, the case's year and services.
    expect(html).toContain("Illuminazione");
    expect(html).toContain("Web design");
  });

  it.each(["draft", "generating"] as const)("returns to Case studies for a case in %s with no pages", async (status) => {
    get.mockResolvedValue(ok({ ...inReview, status, headRevisionId: null }));
    await expect(render()).rejects.toThrow("REDIRECT /case-studies");
    expect(getEditableRevision).not.toHaveBeenCalled();
  });

  it("opens a Bozza brought back from Approvato editable, with Approva and no banner (owner 2026-12-10)", async () => {
    get.mockResolvedValue(ok({ ...inReview, status: "draft", approvedRevisionId: revision.id }));
    getEditableRevision.mockResolvedValue(ok({ ...revision, status: "approved" }));
    const html = await render();
    expect(html).toContain('data-status="draft"');
    expect(html).toContain('data-editable="true"');
    expect(html).not.toContain(dict.configurator.approvedEdit.banner);
    expect(html).toContain(`>${dict.configurator.approve}</button>`);
  });

  it("opens a Bozza with a working head (a copy of one) editable, with Approva (owner 2026-12-10)", async () => {
    get.mockResolvedValue(ok({ ...inReview, status: "draft" }));
    const html = await render();
    expect(html).toContain('data-status="draft"');
    expect(html).toContain('data-editable="true"');
    expect(html).toContain(`>${dict.configurator.approve}</button>`);
  });

  it("offers Scarta e elimina, just before Approva, on a Bozza only (owner 2026-12-11)", async () => {
    const scarta = `>${dict.caseStudies.delete.topButton}</button>`;
    get.mockResolvedValue(ok({ ...inReview, status: "draft" }));
    const html = await render();
    expect(html).toContain(scarta);
    expect(html.indexOf(scarta)).toBeLessThan(html.indexOf(`>${dict.configurator.approve}</button>`));
    get.mockResolvedValue(ok({ ...inReview }));
    expect(await render()).not.toContain(scarta);
    get.mockResolvedValue(ok({ ...inReview, status: "approved", approvedRevisionId: revision.id }));
    getEditableRevision.mockResolvedValue(ok({ ...revision, status: "approved" }));
    expect(await render()).not.toContain(scarta);
  });

  it("offers Scarta case for a Da approvare case only, never on an approved one (owner 2026-11-30, relabelled 2026-12-02)", async () => {
    const elimina = `>${dict.caseStudies.delete.inReviewButton}</button>`;
    expect(await render()).toContain(elimina);
    get.mockResolvedValue(ok({ ...inReview, status: "approved", approvedRevisionId: revision.id }));
    getEditableRevision.mockResolvedValue(ok({ ...revision, status: "approved" }));
    expect(await render()).not.toContain(elimina);
  });

  it("opens an approved case editable under the banner, with no Approva, Aggiorna or Scarta while nothing is pending (Story 4.9)", async () => {
    get.mockResolvedValue(ok({ ...inReview, status: "approved", approvedRevisionId: revision.id }));
    getEditableRevision.mockResolvedValue(ok({ ...revision, status: "approved" }));
    const html = await render();
    expect(html).toContain('data-status="approved"');
    expect(html).toContain('data-editable="true"');
    expect(html).toContain(dict.configurator.approvedEdit.banner);
    expect(html).not.toContain(dict.configurator.approvedEdit.update);
    expect(html).not.toContain(dict.configurator.approvedEdit.discard);
    expect(html).not.toContain(`>${dict.configurator.approve}</button>`);
  });

  it("shows Condividi on an approved case with no pending copy, never on a Da approvare one (owner 2026-11-30, 2026-12-15)", async () => {
    const esporta = `aria-label="Condividi ${inReview.name}"`;
    expect(await render()).not.toContain(esporta);
    get.mockResolvedValue(ok({ ...inReview, status: "approved", approvedRevisionId: revision.id }));
    getEditableRevision.mockResolvedValue(ok({ ...revision, status: "approved" }));
    const html = await render();
    expect(html).toContain(esporta);
    expect(html).not.toContain('hidden="" class="contents"');
    // A case approved before Story 4.8 has no approved revision to export.
    get.mockResolvedValue(ok({ ...inReview, status: "approved", approvedRevisionId: null }));
    getEditableRevision.mockResolvedValue(ok(revision));
    expect(await render()).not.toContain(esporta);
  });

  it("reopens an approved case with its pending copy: the copy's edits, Aggiorna and Scarta (Story 4.9)", async () => {
    const COPY = "dddddddd-0000-4000-8000-000000000002";
    get.mockResolvedValue(ok({ ...inReview, status: "approved", approvedRevisionId: revision.id, headRevisionId: COPY }));
    const doc = caseHistoryV2(FORMAT_IDS);
    doc.formats.presentazione_16_9!.pages[0]!.name = "Copertina corretta";
    getEditableRevision.mockResolvedValue(ok({ ...revision, id: COPY, status: "working", doc }));
    const html = await render();
    expect(html).toContain('data-editable="true"');
    // The copy's page, named as edited (the left panel names the page its tools act on).
    expect(html).toContain("Copertina corretta");
    expect(html).toContain(dict.configurator.approvedEdit.banner);
    expect(html).toContain(dict.configurator.approvedEdit.update);
    expect(html).toContain(dict.configurator.approvedEdit.discard);
    // Owner 2026-11-30: Condividi (was Esporta) hides (kept mounted) until the copy is saved or discarded.
    expect(html).toMatch(/<div hidden="" class="contents">.*aria-label="Condividi /s);
  });

  it("keeps an approved case with no approved revision (from before Story 4.8) read-only, with no pending copy", async () => {
    get.mockResolvedValue(ok({ ...inReview, status: "approved", approvedRevisionId: null }));
    getEditableRevision.mockResolvedValue(ok(revision));
    const html = await render();
    expect(html).toContain('data-editable="false"');
    expect(html).not.toContain(dict.configurator.approvedEdit.update);
  });

  it("keeps an approved case read-only when its head is neither its approved revision nor a working copy", async () => {
    get.mockResolvedValue(ok({ ...inReview, status: "approved", approvedRevisionId: "dddddddd-0000-4000-8000-000000000009" }));
    getEditableRevision.mockResolvedValue(ok({ ...revision, status: "approved" }));
    expect(await render()).toContain('data-editable="false"');
  });

  it("lets the working head of an In revisione case be edited, and nothing else (Story 4.3a)", async () => {
    expect(await render()).toContain('data-editable="true"');
    getEditableRevision.mockResolvedValue(ok({ ...revision, status: "approved" }));
    expect(await render()).toContain('data-editable="false"');
    getEditableRevision.mockResolvedValue(ok(null));
    expect(await render()).toContain('data-editable="false"');
  });

  it("returns to Case studies for an unknown id", async () => {
    get.mockResolvedValue(err({ code: "NOT_FOUND", message: "No case study with this id." }));
    await expect(render("nope")).rejects.toThrow("REDIRECT /case-studies");
  });

  it("renders nothing without a usable actor", async () => {
    requireSurface.mockResolvedValue(null);
    expect(await render()).toBe("");
    expect(get).not.toHaveBeenCalled();
  });

  it("throws into the error boundary on any other load failure", async () => {
    getEditableRevision.mockResolvedValue(err({ code: "REVISION_LOOKUP_FAILED", message: "x" }));
    await expect(render()).rejects.toThrow("REVISION_LOOKUP_FAILED");
    getEditableRevision.mockResolvedValue(ok(revision));
    getRendition.mockResolvedValue(err({ code: "STORAGE_FAILED", message: "x" }));
    await expect(render()).rejects.toThrow("STORAGE_FAILED");
  });
});
