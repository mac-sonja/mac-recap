// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/app/_lib/action-result";
import type {
  Client,
  ClientIntroStart,
  ClientBriefFieldSaved,
  ClientDetail,
  ClientResultsSaved,
  ClientTestimonialSaved,
  ClientSector,
  ListedClientAsset,
  PresignedClientLogoUpload,
  PresignedClientMaterial,
} from "@/modules/case-study";
import { fill, it as dict } from "@/shared/i18n/it";

const replace = vi.fn();
const push = vi.fn();
const refresh = vi.fn();
const back = vi.fn();
const calls: string[] = [];
const createClient = vi.fn<(input: unknown) => Promise<ActionResult<Client>>>();
const updateClient = vi.fn<(input: unknown) => Promise<ActionResult<Client>>>();
const saveClientBriefField = vi.fn<(input: unknown) => Promise<ActionResult<ClientBriefFieldSaved>>>();
const saveClientResults = vi.fn<(input: unknown) => Promise<ActionResult<ClientResultsSaved>>>();
const saveClientTestimonial = vi.fn<(input: unknown) => Promise<ActionResult<ClientTestimonialSaved>>>();
const requestClientLogoUpload = vi.fn<(input: unknown) => Promise<ActionResult<PresignedClientLogoUpload>>>();
const confirmClientLogoUpload = vi.fn<(input: unknown) => Promise<ActionResult<{ logoId: string }>>>();
const requestClientMaterialUpload = vi.fn<(input: unknown) => Promise<ActionResult<PresignedClientMaterial>>>();
const confirmClientMaterialUpload = vi.fn<(input: unknown) => Promise<ActionResult<ListedClientAsset>>>();
const listClientMaterial = vi.fn<(input: unknown) => Promise<ActionResult<ListedClientAsset[]>>>();
const removeClientMaterial = vi.fn<(input: unknown) => Promise<ActionResult<void>>>();
const addClientSector = vi.fn<(input: unknown) => Promise<ActionResult<ClientSector>>>();
const deleteClient = vi.fn<(input: unknown) => Promise<ActionResult<{ deletedCases: number }>>>();
const startClientIntro = vi.fn<(input: unknown) => Promise<ActionResult<ClientIntroStart>>>();
const uploadFile = vi.fn<(target: unknown, file: Blob) => Promise<void>>();

/** Records the call order across actions. */
const traced =
  <A extends unknown[], R>(name: string, fn: (...args: A) => R) =>
  (...args: A) => {
    calls.push(name);
    return fn(...args);
  };

// The client intro is set aside (`CLIENT_INTRO_ENABLED`, owner 2026-12-09); its tests turn it on.
const features = vi.hoisted(() => ({ CLIENT_INTRO_ENABLED: false }));
vi.mock("@/shared/features", () => features);
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace, refresh, back }) }));
vi.mock("@/app/(tool)/clients/actions", () => ({
  createClient: traced("createClient", (input: unknown) => createClient(input)),
  updateClient: traced("updateClient", (input: unknown) => updateClient(input)),
  saveClientBriefField: traced("saveClientBriefField", (input: unknown) => saveClientBriefField(input)),
  saveClientResults: traced("saveClientResults", (input: unknown) => saveClientResults(input)),
  saveClientTestimonial: traced("saveClientTestimonial", (input: unknown) => saveClientTestimonial(input)),
  requestClientLogoUpload: traced("requestClientLogoUpload", (input: unknown) => requestClientLogoUpload(input)),
  confirmClientLogoUpload: traced("confirmClientLogoUpload", (input: unknown) => confirmClientLogoUpload(input)),
  requestClientMaterialUpload: traced("requestClientMaterialUpload", (input: unknown) => requestClientMaterialUpload(input)),
  confirmClientMaterialUpload: traced("confirmClientMaterialUpload", (input: unknown) => confirmClientMaterialUpload(input)),
  listClientMaterial: (input: unknown) => listClientMaterial(input),
  removeClientMaterial: traced("removeClientMaterial", (input: unknown) => removeClientMaterial(input)),
  deleteClient: traced("deleteClient", (input: unknown) => deleteClient(input)),
  addClientSector: traced("addClientSector", (input: unknown) => addClientSector(input)),
  // Not traced: it runs in the background after the save's steps (Story 3.11).
  startClientIntro: (input: unknown) => startClientIntro(input),
}));
vi.mock("@/app/(wizard)/_lib/upload", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/app/(wizard)/_lib/upload")>()),
  uploadFile: (target: unknown, file: Blob) => uploadFile(target, file),
}));

const { ClientPanel } = await import("./client-panel");
const { markPanelOpenedInApp, clearPanelOpenedInApp } = await import("../_lib/panel-history");

const SECTORS: ClientSector[] = [
  { key: "interior_design", label: "Interior design" },
  { key: "energia", label: "Energia" },
  { key: "risorse_umane", label: "Risorse umane" },
  { key: "lusso", label: "Lusso" },
];
const LIMITS = {
  nameMax: 120,
  descriptionMax: 400,
  briefMax: 5000,
  resultLabelMax: 80,
  resultValueMax: 20,
  testimonialQuoteMax: 600,
  testimonialAuthorMax: 120,
  sectorLabelMin: 2,
  sectorLabelMax: 40,
  logoTypes: ["image/png", "image/jpeg", "image/webp", "image/svg+xml"],
  logoMaxBytes: 5 * 1024 * 1024,
  logoMinShortSide: 400,
};
const CLIENT_ID = "cccccccc-0000-4000-8000-000000000001";
const OLD_LOGO = "eeeeeeee-0000-4000-8000-000000000001";
const NEW_LOGO = "eeeeeeee-0000-4000-8000-000000000002";
const CREATED: Client = { id: CLIENT_ID, name: "Lumen Srl", code: "LUM", industry: "energia", description: "Brand.", logoId: null };
const EXISTING: ClientDetail = {
  ...CREATED,
  logoId: OLD_LOGO,
  logoUrl: "https://x/old.png?sig",
  brief: { context: "Contesto.", solution: "Soluzione.", results: [], testimonialQuote: "", testimonialAuthor: "" },
};

const png = (name = "logo.png") => new File([new Uint8Array(2048)], name, { type: "image/png" });
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement | HTMLTextAreaElement;
const pill = (name: string) => screen.getByRole("radio", { name });
const primary = (name: "Aggiungi" | "Salva") => screen.getByRole("button", { name });
const fileInputs = () => document.querySelectorAll<HTMLInputElement>("input[type=file]");
const logoInput = () => fileInputs()[0];
const setup = () => userEvent.setup({ applyAccept: false });
const describedText = (el: Element) =>
  (el.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" | ");

const renderPanel = (client: ClientDetail | null = null, caseCount: number | null = null) =>
  render(<ClientPanel client={client} caseCount={caseCount} sectors={SECTORS} limits={LIMITS} />);

/** Fills every field of a new client and picks a logo. */
async function fillAll(user: ReturnType<typeof setup>) {
  fireEvent.change(field("Nome"), { target: { value: " Lumen Srl " } });
  await user.click(pill("Lusso"));
  await user.click(pill("Energia"));
  fireEvent.change(field("Descrizione"), { target: { value: " Brand. " } });
  await user.upload(logoInput(), png());
  await waitFor(() => expect(screen.getByRole("img", { name: "Logo Lumen Srl" })).toBeTruthy());
}

beforeEach(() => {
  calls.length = 0;
  features.CLIENT_INTRO_ENABLED = false;
  for (const fn of [
    push,
    replace,
    refresh,
    back,
    createClient,
    updateClient,
    saveClientBriefField,
    saveClientResults,
    saveClientTestimonial,
    requestClientLogoUpload,
    confirmClientLogoUpload,
    requestClientMaterialUpload,
    confirmClientMaterialUpload,
    listClientMaterial,
    removeClientMaterial,
    uploadFile,
    addClientSector,
    startClientIntro,
    deleteClient,
  ]) {
    fn.mockReset();
  }
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn(async () => ({ width: 2400, height: 1600, close: () => undefined })),
  );
  window.confirm = vi.fn(() => true);
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(window.history, "replaceState");
  createClient.mockResolvedValue({ ok: true, value: CREATED });
  updateClient.mockImplementation(async (input) => ({ ok: true, value: { ...CREATED, logoId: (input as { logoId: string }).logoId } }));
  saveClientBriefField.mockImplementation(async (input) => {
    const { field: key, text } = input as ClientBriefFieldSaved;
    return { ok: true, value: { field: key, text } };
  });
  saveClientResults.mockImplementation(async (input) => ({ ok: true, value: { results: (input as ClientResultsSaved).results } }));
  saveClientTestimonial.mockImplementation(async (input) => {
    const { quote, author } = input as ClientTestimonialSaved;
    return { ok: true, value: { quote, author } };
  });
  requestClientLogoUpload.mockResolvedValue({ ok: true, value: { logoId: NEW_LOGO, url: "https://x/logo", method: "PUT", headers: {} } });
  confirmClientLogoUpload.mockResolvedValue({ ok: true, value: { logoId: NEW_LOGO } });
  uploadFile.mockResolvedValue(undefined);
  startClientIntro.mockResolvedValue({ ok: true, value: { outcome: "started", introId: "dddddddd-0000-4000-8000-000000000001", jobId: "dddddddd-0000-4000-8000-000000000002" } });
});
afterEach(() => {
  clearPanelOpenedInApp();
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("ClientPanel, a new client", () => {
  it("opens as Nuovo cliente with the code line, one untitled section (logo before an optional description, no images) and Aggiungi inactive with the missing list", () => {
    renderPanel();
    const sheet = screen.getByRole("dialog", { name: dict.clientPanel.addTitle });
    expect(describedText(sheet)).toBe(dict.clientPanel.addNote);
    // No "01 — Dettagli" title, no second section (owner, 2026-12-09).
    expect(within(sheet).queryAllByRole("heading", { level: 3 })).toEqual([]);
    expect(within(sheet).queryByText(/^01 —/)).toBeNull();
    expect(field("Nome").getAttribute("placeholder")).toBe(dict.clientPanel.details.namePlaceholder);
    expect(document.activeElement).toBe(field("Nome"));
    // Descrizione is optional: only context for the AI that writes the case texts.
    expect(field("Descrizione").getAttribute("placeholder")).toBe(dict.clientPanel.details.descriptionPlaceholder);
    expect(field("Descrizione").hasAttribute("required")).toBe(false);
    expect(field("Descrizione").hasAttribute("aria-required")).toBe(false);
    const logoTile = screen.getByRole("button", { name: "Carica il logo" });
    expect(logoTile.compareDocumentPosition(field("Descrizione")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText(dict.clientPanel.details.labels.images)).toBeNull();
    expect(screen.queryByRole("button", { name: dict.clientPanel.images.addLabel })).toBeNull();
    expect(fileInputs()).toHaveLength(1);
    expect(primary("Aggiungi").getAttribute("aria-disabled")).toBe("true");
    expect(describedText(primary("Aggiungi"))).toBe("Per andare avanti manca: Nome, Settore, Logo.");
    expect(screen.queryByRole("button", { name: "Elimina cliente" })).toBeNull();
    // Contesto, Soluzione, Risultati and Testimonial are asked on the case only (owner, 2026-12-09).
    for (const label of ["Contesto", "Soluzione", "Risultato 1, cosa misuri", "Frase del cliente"]) expect(screen.queryByLabelText(label)).toBeNull();
  });

  it("keeps the picked logo in the browser, then on Aggiungi creates, uploads the logo, links it and opens the client page", async () => {
    const user = setup();
    renderPanel();
    await fillAll(user);
    expect(calls).toEqual([]);
    expect(primary("Aggiungi").hasAttribute("aria-disabled")).toBe(false);

    await user.click(primary("Aggiungi"));
    await waitFor(() => expect(replace).toHaveBeenCalledWith(`/clients/${CLIENT_ID}`, undefined));
    expect(calls).toEqual([
      "createClient",
      "requestClientLogoUpload",
      "confirmClientLogoUpload",
      "updateClient",
    ]);
    expect(createClient).toHaveBeenCalledWith({ name: "Lumen Srl", industry: "energia", description: "Brand." });
    expect(updateClient).toHaveBeenCalledWith({ clientId: CLIENT_ID, name: "Lumen Srl", industry: "energia", description: "Brand.", logoId: NEW_LOGO });
    expect(window.history.replaceState).toHaveBeenCalledWith(null, "", `/clients/${CLIENT_ID}?modifica=1`);
    // The client intro is set aside: nothing starts it.
    expect(startClientIntro).not.toHaveBeenCalled();
  });

  it("creates a client without a description: Descrizione is optional", async () => {
    const user = setup();
    renderPanel();
    await fillAll(user);
    fireEvent.change(field("Descrizione"), { target: { value: "" } });
    expect(primary("Aggiungi").hasAttribute("aria-disabled")).toBe(false);
    await user.click(primary("Aggiungi"));
    await waitFor(() => expect(replace).toHaveBeenCalledWith(`/clients/${CLIENT_ID}`, undefined));
    expect(createClient).toHaveBeenCalledWith({ name: "Lumen Srl", industry: "energia", description: "" });
  });

  it("with the client intro on: starts the intro's draft after the logo is linked, and opens the client page once the start has answered (Story 3.11)", async () => {
    features.CLIENT_INTRO_ENABLED = true;
    const user = setup();
    let answer: (value: ActionResult<ClientIntroStart>) => void = () => undefined;
    startClientIntro.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    updateClient.mockImplementation(async (input) => {
      expect(startClientIntro).not.toHaveBeenCalled();
      return { ok: true, value: { ...CREATED, logoId: (input as { logoId: string }).logoId } };
    });
    renderPanel();
    await fillAll(user);
    await user.click(primary("Aggiungi"));
    await waitFor(() => expect(startClientIntro).toHaveBeenCalledWith({ clientId: CLIENT_ID }));
    // The intro has not moved yet: the page waits.
    expect(replace).not.toHaveBeenCalled();
    await act(async () => answer({ ok: true, value: { outcome: "started", introId: "dddddddd-0000-4000-8000-000000000001", jobId: "dddddddd-0000-4000-8000-000000000002" } }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith(`/clients/${CLIENT_ID}`, undefined));
    expect(startClientIntro).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a refusal", () => Promise.resolve({ ok: false as const, status: 409, error: { code: "NO_CLIENT_IMAGES", message: "x" } })],
    ["a network failure", () => Promise.reject(new Error("network"))],
  ])("with the client intro on: opens the client page after %s of the intro's start, showing nothing", async (_name, answer) => {
    features.CLIENT_INTRO_ENABLED = true;
    const user = setup();
    startClientIntro.mockImplementation(answer);
    renderPanel();
    await fillAll(user);
    await user.click(primary("Aggiungi"));
    await waitFor(() => expect(replace).toHaveBeenCalledWith(`/clients/${CLIENT_ID}`, undefined));
    expect(screen.queryByText(dict.clients.errors.generic)).toBeNull();
  });

  it("asks before closing with entries; cancelling the confirm keeps the panel", async () => {
    vi.mocked(window.confirm).mockReturnValue(false);
    const user = setup();
    renderPanel();
    fireEvent.change(field("Nome"), { target: { value: "Lumen" } });
    await user.click(screen.getByRole("button", { name: "Annulla" }));
    expect(window.confirm).toHaveBeenCalledWith(dict.wizard.unsavedConfirm);
    expect(replace).not.toHaveBeenCalled();
    act(() => {
      document.querySelector("dialog")!.dispatchEvent(new Event("cancel", { cancelable: true }));
    });
    expect(window.confirm).toHaveBeenCalledTimes(2);
    expect(replace).not.toHaveBeenCalled();
    expect((document.querySelector("dialog") as HTMLDialogElement).open).toBe(true);

    vi.mocked(window.confirm).mockReturnValue(true);
    await user.click(screen.getByRole("button", { name: "Chiudi" }));
    expect(replace).toHaveBeenCalledWith("/clients", { scroll: false });
  });

  it("closes at once when nothing was entered", async () => {
    const user = setup();
    renderPanel();
    await user.click(screen.getByRole("button", { name: "Annulla" }));
    expect(window.confirm).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith("/clients", { scroll: false });
  });

  it("does not open below 1024 px", () => {
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
    renderPanel();
    expect(document.querySelector("dialog")).toBeNull();
  });
});

describe("ClientPanel, an existing client", () => {
  const existing = () => renderPanel(EXISTING, 2);

  it("opens as Modifica cliente, prefilled with the data and logo (no brief fields, no images), with Elimina cliente at the bottom", () => {
    existing();
    const sheet = screen.getByRole("dialog", { name: dict.clientPanel.editTitle });
    expect(describedText(sheet)).toBe(fill(dict.clientPanel.editNote, { code: "LUM" }));
    expect(field("Nome").value).toBe("Lumen Srl");
    expect(pill("Energia").getAttribute("aria-checked")).toBe("true");
    expect(field("Descrizione").value).toBe("Brand.");
    expect(screen.queryByLabelText("Contesto")).toBeNull();
    expect(screen.getByRole("img", { name: "Logo Lumen Srl" }).getAttribute("src")).toBe(EXISTING.logoUrl);
    expect(describedText(screen.getByRole("button", { name: "Cambia logo" }))).toContain(dict.clientPanel.details.logoReplaceHint);
    // The client's images are no longer asked here: one image and a PDF don't hold Salva back.
    expect(screen.queryByRole("img", { name: "Immagine 1" })).toBeNull();
    expect(screen.queryByText("brief.pdf")).toBeNull();
    expect(primary("Salva").hasAttribute("aria-disabled")).toBe(false);
    const remove = screen.getByRole("button", { name: "Elimina cliente" });
    const body = sheet.querySelector("[data-sheet-body]")!;
    expect(body.lastElementChild?.contains(remove)).toBe(true);
  });

  it("with the client intro on: Salva starts the intro's draft too, with the same rule as Aggiungi (Story 3.11)", async () => {
    features.CLIENT_INTRO_ENABLED = true;
    const user = setup();
    renderPanel(EXISTING, 2);
    await user.click(primary("Salva"));
    await waitFor(() => expect(replace).toHaveBeenCalledWith(`/clients/${CLIENT_ID}`, { scroll: false }));
    expect(startClientIntro).toHaveBeenCalledWith({ clientId: CLIENT_ID });
  });

  it("uploads a picked logo at once and links it on Salva, without starting the set-aside intro", async () => {
    const user = setup();
    existing();
    await user.upload(logoInput(), png("nuovo-logo.png"));
    await waitFor(() => expect(confirmClientLogoUpload).toHaveBeenCalledTimes(1));
    expect(updateClient).not.toHaveBeenCalled();

    await user.click(primary("Salva"));
    await waitFor(() => expect(replace).toHaveBeenCalledWith(`/clients/${CLIENT_ID}`, { scroll: false }));
    expect(requestClientLogoUpload).toHaveBeenCalledTimes(1);
    expect(updateClient).toHaveBeenCalledWith({ clientId: CLIENT_ID, name: "Lumen Srl", industry: "energia", description: "Brand.", logoId: NEW_LOGO });
    expect(startClientIntro).not.toHaveBeenCalled();
    expect(requestClientMaterialUpload).not.toHaveBeenCalled();
  });

  it("closes without asking when everything is saved, back to the client page", async () => {
    const user = setup();
    existing();
    await user.click(screen.getByRole("button", { name: "Annulla" }));
    expect(window.confirm).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith(`/clients/${CLIENT_ID}`, { scroll: false });
  });

  it("asks before closing with a changed name", async () => {
    vi.mocked(window.confirm).mockReturnValue(false);
    const user = setup();
    existing();
    fireEvent.change(field("Nome"), { target: { value: "Lumen Group" } });
    await user.click(screen.getByRole("button", { name: "Annulla" }));
    expect(window.confirm).toHaveBeenCalledWith(dict.wizard.unsavedConfirm);
    expect(replace).not.toHaveBeenCalled();
  });
});

/** A promise the test settles. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const statusText = () => document.querySelector("[role=status]")?.textContent ?? "";

describe("ClientPanel, the logo", () => {
  it("refuses an unsafe SVG with its message and never uploads it", async () => {
    const user = setup();
    renderPanel(EXISTING);
    const svg = new File(['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'], "logo.svg", { type: "image/svg+xml" });
    await user.upload(logoInput(), svg);
    expect(await screen.findByText(dict.clients.errors.logoUnsafe)).toBeTruthy();
    expect(requestClientLogoUpload).not.toHaveBeenCalled();
  });

  it("refuses a raster logo under 400 px before any request", async () => {
    const user = setup();
    vi.mocked(createImageBitmap).mockResolvedValue({ width: 300, height: 900, close: () => undefined } as unknown as ImageBitmap);
    renderPanel(EXISTING);
    await user.upload(logoInput(), png());
    expect(await screen.findByText(fill(dict.clients.errors.logoTooSmall, { px: 400 }))).toBeTruthy();
    expect(requestClientLogoUpload).not.toHaveBeenCalled();
  });

  it("ignores a slower, older pick's measurement", async () => {
    const user = setup();
    const slow = deferred<ImageBitmap>();
    vi.mocked(createImageBitmap)
      .mockReturnValueOnce(slow.promise)
      .mockResolvedValueOnce({ width: 800, height: 800, close: () => undefined } as unknown as ImageBitmap);
    renderPanel();
    await user.upload(logoInput(), png("vecchio.png"));
    await user.upload(logoInput(), png("nuovo.png"));
    await waitFor(() => expect(screen.getByRole("button", { name: "Cambia logo" })).toBeTruthy());
    await act(async () => slow.resolve({ width: 100, height: 100, close: () => undefined } as unknown as ImageBitmap));
    expect(screen.queryByText(fill(dict.clients.errors.logoTooSmall, { px: 400 }))).toBeNull();
  });

  it("shows the replace line and a whole number of MB for a new client too", () => {
    render(
      <ClientPanel client={null} caseCount={null} sectors={SECTORS} limits={{ ...LIMITS, logoMaxBytes: 5.4 * 1024 * 1024 }} />,
    );
    expect(screen.getByText(dict.clientPanel.details.logoReplaceHint)).toBeTruthy();
    expect(screen.getByText(/fino a 5 MB\./)).toBeTruthy();
  });

  it("links the logo again on Salva after a failed link, without a second upload", async () => {
    const user = setup();
    renderPanel();
    await fillAll(user);
    updateClient.mockResolvedValueOnce({ ok: false, status: 500, error: { code: "INTERNAL", message: "down" } });
    await user.click(primary("Aggiungi"));
    expect(await screen.findByText(dict.clients.errors.logoFailed)).toBeTruthy();
    expect(refresh).toHaveBeenCalled();
    await user.click(primary("Salva"));
    await waitFor(() => expect(replace).toHaveBeenCalledWith(`/clients/${CLIENT_ID}`, { scroll: false }));
    expect(requestClientLogoUpload).toHaveBeenCalledTimes(1);
    expect(updateClient).toHaveBeenCalledTimes(2);
    expect(updateClient).toHaveBeenLastCalledWith(expect.objectContaining({ logoId: NEW_LOGO }));
  });
  it("discards a client created here whose logo never linked, once closing is confirmed", async () => {
    const user = setup();
    renderPanel();
    await fillAll(user);
    updateClient.mockResolvedValueOnce({ ok: false, status: 500, error: { code: "INTERNAL", message: "down" } });
    deleteClient.mockResolvedValue({ ok: true, value: { deletedCases: 0 } });
    await user.click(primary("Aggiungi"));
    expect(await screen.findByText(dict.clients.errors.logoFailed)).toBeTruthy();
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    await user.click(screen.getByRole("button", { name: dict.clientPanel.cancel }));
    expect(confirm).toHaveBeenLastCalledWith(dict.clientPanel.discardNoLogo);
    expect(deleteClient).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: dict.clientPanel.cancel }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/clients", { scroll: false }));
    expect(deleteClient).toHaveBeenCalledExactlyOnceWith({ clientId: CLIENT_ID, confirmName: "Lumen Srl" });
    confirm.mockRestore();
  });
});

describe("ClientPanel, saving", () => {
  it("shows CLIENT_NAME_TAKEN on Nome and calls nothing else", async () => {
    const user = setup();
    renderPanel();
    await fillAll(user);
    createClient.mockResolvedValue({ ok: false, status: 409, error: { code: "CLIENT_NAME_TAKEN", message: "taken" } });
    await user.click(primary("Aggiungi"));
    expect(await screen.findByText(dict.clients.errors.nameTaken)).toBeTruthy();
    expect(field("Nome").getAttribute("aria-invalid")).toBe("true");
    expect(calls).toEqual(["createClient"]);
    expect(replace).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("creates once on a double Aggiungi", async () => {
    const user = setup();
    const created = deferred<ActionResult<Client>>();
    createClient.mockReturnValue(created.promise);
    renderPanel();
    await fillAll(user);
    await user.click(primary("Aggiungi"));
    await user.click(primary("Aggiungi"));
    await act(async () => created.resolve({ ok: true, value: CREATED }));
    await waitFor(() => expect(replace).toHaveBeenCalled());
    expect(createClient).toHaveBeenCalledTimes(1);
  });

  it("on an existing client, saves a rename with the current logo, and calls nothing when unchanged", async () => {
    const user = setup();
    renderPanel(EXISTING);
    await user.click(primary("Salva"));
    await waitFor(() => expect(replace).toHaveBeenCalledTimes(1));
    expect(updateClient).not.toHaveBeenCalled();
    cleanup();
    replace.mockReset();

    renderPanel(EXISTING);
    fireEvent.change(field("Nome"), { target: { value: "Lumen Group" } });
    await user.click(primary("Salva"));
    await waitFor(() => expect(replace).toHaveBeenCalledTimes(1));
    expect(updateClient).toHaveBeenCalledWith({ clientId: CLIENT_ID, name: "Lumen Group", industry: "energia", description: "Brand.", logoId: OLD_LOGO });
  });
});

describe("ClientPanel, leaving", () => {
  const PANEL_URL = "/clients?nuovo=1";
  const popTo = (url: string) => {
    window.history.replaceState(null, "", url);
    const event = new PopStateEvent("popstate", { state: null });
    act(() => {
      window.dispatchEvent(event);
    });
  };

  it("asks before Back with entries; cancelled, the panel URL comes back and the router never hears it", () => {
    vi.mocked(window.confirm).mockReturnValue(false);
    window.history.replaceState(null, "", PANEL_URL);
    const pushState = vi.spyOn(window.history, "pushState");
    const routerHeard = vi.fn();
    window.addEventListener("popstate", routerHeard);
    renderPanel();
    fireEvent.change(field("Nome"), { target: { value: "Lumen" } });
    popTo("/clients");
    window.removeEventListener("popstate", routerHeard);
    expect(window.confirm).toHaveBeenCalledWith(dict.wizard.unsavedConfirm);
    expect(pushState).toHaveBeenCalledTimes(1);
    expect(String(pushState.mock.calls[0][2])).toContain(PANEL_URL);
    expect(routerHeard).not.toHaveBeenCalled();
  });

  it("lets Back through after a confirmed discard, and without entries asks nothing", () => {
    window.history.replaceState(null, "", PANEL_URL);
    const pushState = vi.spyOn(window.history, "pushState");
    renderPanel();
    popTo("/clients");
    expect(window.confirm).not.toHaveBeenCalled();
    cleanup();

    window.history.replaceState(null, "", PANEL_URL);
    renderPanel();
    fireEvent.change(field("Nome"), { target: { value: "Lumen" } });
    popTo("/clients");
    expect(window.confirm).toHaveBeenCalledTimes(1);
    expect(pushState).not.toHaveBeenCalled();
  });

  it("goes back instead of replacing when a link in the app opened the panel", async () => {
    const user = setup();
    markPanelOpenedInApp();
    renderPanel();
    await user.click(screen.getByRole("button", { name: "Annulla" }));
    expect(back).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalled();
  });
});

describe("ClientPanel, Settore", () => {
  const sectorField = () => field(dict.clientPanel.details.sector.newName) as HTMLInputElement;
  const addSector = () => screen.getByRole("button", { name: dict.clientPanel.details.sector.addName });
  const checked = () => screen.getAllByRole("radio").filter((radio) => radio.getAttribute("aria-checked") === "true").map((radio) => radio.textContent);

  it("is one choice: a labelled radio group in list order, no multi-select hint, the add field and an inactive Aggiungi", () => {
    renderPanel();
    const group = screen.getByRole("radiogroup", { name: "Settore" });
    expect(within(group).getAllByRole("radio").map((radio) => radio.textContent)).toEqual(["Interior design", "Energia", "Risorse umane", "Lusso"]);
    expect(screen.queryByText("Puoi sceglierne più di uno.")).toBeNull();
    expect(sectorField().getAttribute("placeholder")).toBe("Per esempio: Nautica");
    expect(addSector().textContent).toBe("Aggiungi");
    expect(addSector().getAttribute("aria-disabled")).toBe("true");
  });

  it("selecting another pill switches: only one is selected", async () => {
    const user = setup();
    renderPanel(EXISTING);
    expect(checked()).toEqual(["Energia"]);
    await user.click(pill("Lusso"));
    expect(checked()).toEqual(["Lusso"]);
  });

  it("arrow keys choose a sector and the save sends that one", async () => {
    const user = setup();
    renderPanel(EXISTING);
    pill("Energia").focus();
    await user.keyboard("{ArrowRight}");
    expect(checked()).toEqual(["Risorse umane"]);
    expect(document.activeElement).toBe(pill("Risorse umane"));
    await user.click(primary("Salva"));
    await waitFor(() => expect(updateClient).toHaveBeenCalledWith(expect.objectContaining({ industry: "risorse_umane" })));
  });

  it("adds a new sector on a new client (no client needed), shows its pill selected and empties the field", async () => {
    const user = setup();
    addClientSector.mockResolvedValue({ ok: true, value: { key: "nautica", label: "Nautica" } });
    renderPanel();
    await user.type(sectorField(), "  Nautica ");
    expect(addSector().getAttribute("aria-disabled")).toBeNull();
    await user.click(addSector());
    expect(addClientSector).toHaveBeenCalledExactlyOnceWith({ label: "Nautica" });
    expect(createClient).not.toHaveBeenCalled();
    await waitFor(() => expect(checked()).toEqual(["Nautica"]));
    expect(screen.getAllByRole("radio").map((radio) => radio.textContent).at(-1)).toBe("Nautica");
    expect(sectorField().value).toBe("");
    expect(statusText()).toContain(fill(dict.clientPanel.details.sector.selected, { label: "Nautica" }));
  });

  it("Enter in the field adds too", async () => {
    const user = setup();
    addClientSector.mockResolvedValue({ ok: true, value: { key: "nautica", label: "Nautica" } });
    renderPanel();
    await user.type(sectorField(), "Nautica{Enter}");
    await waitFor(() => expect(checked()).toEqual(["Nautica"]));
  });

  it("selects the existing sector for the same name (case, accents, spaces aside), with no request and no new pill", async () => {
    const user = setup();
    renderPanel();
    await user.type(sectorField(), " ENERGÌA ");
    await user.click(addSector());
    expect(addClientSector).not.toHaveBeenCalled();
    expect(checked()).toEqual(["Energia"]);
    expect(screen.getAllByRole("radio")).toHaveLength(4);
    expect(sectorField().value).toBe("");
  });

  it("selects the sector the server returns when another person added it meanwhile, without a second pill", async () => {
    const user = setup();
    addClientSector.mockResolvedValue({ ok: true, value: { key: "lusso", label: "Lusso" } });
    renderPanel();
    await user.type(sectorField(), "Lussó");
    await user.click(addSector());
    await waitFor(() => expect(checked()).toEqual(["Lusso"]));
    expect(screen.getAllByRole("radio")).toHaveLength(4);
  });

  it.each([
    ["one character", "N"],
    ["41 characters", "x".repeat(41)],
  ])("refuses %s under the field, saving nothing", async (_label, text) => {
    renderPanel();
    fireEvent.change(sectorField(), { target: { value: text } });
    fireEvent.click(addSector());
    const message = fill(dict.clientPanel.details.sector.length, { min: 2, max: 40 });
    expect(await screen.findByText(message)).toBeTruthy();
    expect(describedText(sectorField())).toBe(message);
    expect(sectorField().getAttribute("aria-invalid")).toBe("true");
    expect(addClientSector).not.toHaveBeenCalled();
    expect(checked()).toEqual([]);
  });

  it.each([
    ["a server error", { ok: false as const, status: 500, error: { code: "CLIENT_WRITE_FAILED", message: "m" } }],
    ["a network error", null],
  ])("on %s says so under the field and keeps the typed text", async (_label, result) => {
    const user = setup();
    if (result === null) addClientSector.mockRejectedValue(new Error("offline"));
    else addClientSector.mockResolvedValue(result);
    renderPanel();
    await user.type(sectorField(), "Nautica");
    await user.click(addSector());
    expect(await screen.findByText("Non siamo riusciti ad aggiungerlo. Riprova.")).toBeTruthy();
    expect(sectorField().value).toBe("Nautica");
    expect(checked()).toEqual([]);
  });

  const cancel = () => screen.getByRole("button", { name: "Annulla" });
  const dialogOpen = () => (document.querySelector("dialog") as HTMLDialogElement).open;

  it("an existing client with only its sector changed: Annulla asks first and, cancelled, stays open", async () => {
    vi.mocked(window.confirm).mockReturnValue(false);
    const user = setup();
    renderPanel(EXISTING);
    await user.click(pill("Lusso"));
    await user.click(cancel());
    expect(window.confirm).toHaveBeenCalledWith(dict.wizard.unsavedConfirm);
    expect(replace).not.toHaveBeenCalled();
    expect(back).not.toHaveBeenCalled();
    expect(dialogOpen()).toBe(true);
  });

  it.each([
    ["only a sector picked", async (user: ReturnType<typeof setup>) => user.click(pill("Lusso"))],
    ["only text in the add field", async (user: ReturnType<typeof setup>) => user.type(sectorField(), "Nautica")],
  ])("a new client with %s: closing asks first", async (_label, enter) => {
    vi.mocked(window.confirm).mockReturnValue(false);
    const user = setup();
    renderPanel();
    await enter(user);
    await user.click(cancel());
    expect(window.confirm).toHaveBeenCalledWith(dict.wizard.unsavedConfirm);
    expect(replace).not.toHaveBeenCalled();
    expect(dialogOpen()).toBe(true);
  });

  it("Salva with a sector typed but not added stops with a message under the field and focuses it", async () => {
    const user = setup();
    renderPanel(EXISTING);
    await user.type(sectorField(), "Nautica");
    await user.click(primary("Salva"));
    const message = dict.clientPanel.details.sector.pending;
    expect(message).toBe("Premi Aggiungi per usare questo settore.");
    expect(await screen.findByText(message)).toBeTruthy();
    expect(describedText(sectorField())).toBe(message);
    expect(document.activeElement).toBe(sectorField());
    expect(updateClient).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  it("keeps Salva inactive while a sector is being added", async () => {
    const user = setup();
    let finish: (value: ActionResult<ClientSector>) => void = () => undefined;
    addClientSector.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    renderPanel(EXISTING);
    expect(primary("Salva").getAttribute("aria-disabled")).toBeNull();
    await user.type(sectorField(), "Nautica");
    await user.click(addSector());
    await waitFor(() => expect(primary("Salva").getAttribute("aria-disabled")).toBe("true"));
    await user.click(primary("Salva"));
    expect(updateClient).not.toHaveBeenCalled();
    await act(async () => finish({ ok: true, value: { key: "nautica", label: "Nautica" } }));
    await waitFor(() => expect(primary("Salva").getAttribute("aria-disabled")).toBeNull());
    expect(checked()).toEqual(["Nautica"]);
  });

  it("a late add after a newer pick adds the pill but keeps the newer pick, announcing nothing", async () => {
    const user = setup();
    let finish: (value: ActionResult<ClientSector>) => void = () => undefined;
    addClientSector.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    renderPanel();
    await user.type(sectorField(), "Nautica");
    await user.click(addSector());
    await user.click(pill("Lusso"));
    await act(async () => finish({ ok: true, value: { key: "nautica", label: "Nautica" } }));
    await waitFor(() => expect(screen.getAllByRole("radio").map((radio) => radio.textContent).at(-1)).toBe("Nautica"));
    expect(checked()).toEqual(["Lusso"]);
    expect(statusText()).not.toContain(fill(dict.clientPanel.details.sector.selected, { label: "Nautica" }));
  });

  it("shows the server's sector refusal on the pills and focuses the selected one", async () => {
    const user = setup();
    renderPanel(EXISTING);
    updateClient.mockResolvedValue({ ok: false, status: 400, error: { code: "CLIENT_FIELD_INVALID", message: "m", fields: ["industry"] } });
    fireEvent.change(field("Nome"), { target: { value: "Lumen Group" } });
    await user.click(primary("Salva"));
    const group = await screen.findByRole("radiogroup", { name: "Settore" });
    await waitFor(() => expect(group.getAttribute("aria-invalid")).toBe("true"));
    expect(describedText(group)).toBe(dict.clientPanel.details.errors.required);
    expect(document.activeElement).toBe(pill("Energia"));
  });
});
