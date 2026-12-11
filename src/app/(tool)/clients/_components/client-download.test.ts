import { beforeEach, describe, expect, it, vi } from "vitest";
import { fill, it as dict } from "@/shared/i18n/it";

const { prepareClientExport } = vi.hoisted(() => ({ prepareClientExport: vi.fn() }));
vi.mock("@/app/(tool)/clients/export-actions", () => ({ prepareClientExport }));
const { startBrowserFile, pollBrowserFile } = vi.hoisted(() => ({ startBrowserFile: vi.fn(), pollBrowserFile: vi.fn() }));
vi.mock("@/app/_lib/browser-export/browser-download", () => ({ startBrowserFile, pollBrowserFile }));

const { clientDownload } = await import("./client-download");

const CLIENT_ID = "dddddddd-0000-4000-8000-000000000001";
const refused = (code: string) => ({ ok: false, status: 409, error: { code, message: "x" } });
const PREPARED = { fileName: "LUM Lumen Srl.zip", drawings: [], links: [] };

beforeEach(() => {
  prepareClientExport.mockReset();
  startBrowserFile.mockReset().mockReturnValue("browser-1");
  pollBrowserFile.mockReset();
});

describe("clientDownload (Story 5.9a; made in the browser, owner 2026-12-11)", () => {
  it("asks the server to prepare the client's pack in the ticked formats, makes it here and polls it here", async () => {
    prepareClientExport.mockResolvedValue({ ok: true, value: PREPARED });
    const { onDownload, onPoll } = clientDownload(CLIENT_ID, "Lumen Srl");
    expect(await onDownload(["presentazione_16_9", "carosello_1_1"])).toEqual({ kind: "pending", ticket: "browser-1" });
    expect(prepareClientExport).toHaveBeenCalledExactlyOnceWith({ clientId: CLIENT_ID, formats: ["presentazione_16_9", "carosello_1_1"] });
    expect(startBrowserFile).toHaveBeenCalledExactlyOnceWith(PREPARED);
    pollBrowserFile.mockReturnValueOnce({ kind: "failed" });
    expect(await onPoll("browser-1")).toEqual({ kind: "failed" });
  });

  it.each([
    ["NOT_APPROVED", dict.download.packNotApproved],
    ["FORMAT_NOT_IN_REVISION", dict.download.packFormatMissing],
    ["RENDITION_NOT_READY", dict.download.renditionsNotReady],
    ["FORBIDDEN", fill(dict.download.failedPack, { name: "Lumen Srl" })],
    ["CLIENT_NOT_FOUND", fill(dict.download.failedPack, { name: "Lumen Srl" })],
  ])("turns %s into the dialog's line", async (code, message) => {
    prepareClientExport.mockResolvedValue(refused(code));
    expect(await clientDownload(CLIENT_ID, "Lumen Srl").onDownload(["presentazione_16_9"])).toEqual({ kind: "refused", message });
  });
});
