import { beforeEach, describe, expect, it, vi } from "vitest";
import { fill, it as dict } from "@/shared/i18n/it";

const { prepareCollectionExport } = vi.hoisted(() => ({ prepareCollectionExport: vi.fn() }));
vi.mock("@/app/(wizard)/collections/[collectionId]/actions", () => ({ prepareCollectionExport }));
const { startBrowserFile, pollBrowserFile } = vi.hoisted(() => ({ startBrowserFile: vi.fn(), pollBrowserFile: vi.fn() }));
vi.mock("@/app/_lib/browser-export/browser-download", () => ({ startBrowserFile, pollBrowserFile }));

const { collectionDownload } = await import("./collection-download");

const COLLECTION_ID = "c0c0c0c0-0000-4000-8000-000000000001";
const refused = (code: string) => ({ ok: false, status: 409, error: { code, message: "x" } });
const PREPARED = { fileName: "Pitch moda.zip", drawings: [], links: [] };

beforeEach(() => {
  prepareCollectionExport.mockReset();
  startBrowserFile.mockReset().mockReturnValue("browser-1");
  pollBrowserFile.mockReset();
});

describe("collectionDownload (Story 5.10b; made in the browser, owner 2026-12-11)", () => {
  it("asks the server to prepare the collection in the ticked formats, makes it here and polls it here", async () => {
    prepareCollectionExport.mockResolvedValue({ ok: true, value: PREPARED });
    const { onDownload, onPoll } = collectionDownload(COLLECTION_ID, "Pitch moda");
    expect(await onDownload(["presentazione_16_9", "carosello_1_1"])).toEqual({ kind: "pending", ticket: "browser-1" });
    expect(prepareCollectionExport).toHaveBeenCalledExactlyOnceWith({ collectionId: COLLECTION_ID, formats: ["presentazione_16_9", "carosello_1_1"] });
    pollBrowserFile.mockReturnValueOnce({ kind: "pending" });
    expect(await onPoll("browser-1")).toEqual({ kind: "pending" });
  });

  it.each([
    ["NOT_APPROVED", dict.download.collectionNotApproved],
    ["FORMAT_NOT_IN_REVISION", dict.download.collectionFormatMissing],
    ["EXPORT_TOO_LARGE", dict.download.collectionTooLarge],
    ["POST_NOT_READY", "Il post della raccolta non è ancora pronto."],
    ["RENDITION_NOT_READY", dict.download.renditionsNotReady],
    ["FORBIDDEN", fill(dict.download.failedCollection, { name: "Pitch moda" })],
    ["COLLECTION_NOT_FOUND", fill(dict.download.failedCollection, { name: "Pitch moda" })],
  ])("turns %s into the dialog's line", async (code, message) => {
    prepareCollectionExport.mockResolvedValue(refused(code));
    expect(await collectionDownload(COLLECTION_ID, "Pitch moda").onDownload(["presentazione_16_9"])).toEqual({ kind: "refused", message });
  });

  it("notes Carosello left out of a file with other formats, its post not ready yet (owner, 2026-12-01)", async () => {
    const note = "Carosello non incluso: il post della raccolta non è ancora pronto.";
    expect(dict.download.collectionCaroselloLeftOut).toBe(note);
    prepareCollectionExport.mockResolvedValue({ ok: true, value: { ...PREPARED, leftOut: ["carosello_1_1"] } });
    expect(await collectionDownload(COLLECTION_ID, "Pitch moda").onDownload(["presentazione_16_9", "carosello_1_1"])).toEqual({ kind: "pending", ticket: "browser-1", note });
  });
});
