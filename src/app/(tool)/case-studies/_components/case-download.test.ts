import { beforeEach, describe, expect, it, vi } from "vitest";
import { it as dict } from "@/shared/i18n/it";

const { prepareCaseExport } = vi.hoisted(() => ({ prepareCaseExport: vi.fn() }));
vi.mock("@/app/(tool)/case-studies/export-actions", () => ({ prepareCaseExport }));
const { startBrowserFile, pollBrowserFile } = vi.hoisted(() => ({ startBrowserFile: vi.fn(), pollBrowserFile: vi.fn() }));
vi.mock("@/app/_lib/browser-export/browser-download", () => ({ startBrowserFile, pollBrowserFile }));

const { caseDownload } = await import("./case-download");

const CASE_ID = "aaaaaaaa-0000-4000-8000-000000000001";
const refused = (code: string) => ({ ok: false, status: 409, error: { code, message: "x" } });
const PREPARED = { fileName: "f.pdf", drawings: [], links: [] };

beforeEach(() => {
  prepareCaseExport.mockReset();
  startBrowserFile.mockReset().mockReturnValue("browser-1");
  pollBrowserFile.mockReset();
});

describe("caseDownload (Story 5.3; made in the browser, owner 2026-12-11)", () => {
  it("asks the server to prepare the case in the ticked formats, makes the file here and polls it here", async () => {
    prepareCaseExport.mockResolvedValue({ ok: true, value: PREPARED });
    const { onDownload, onPoll } = caseDownload(CASE_ID);
    expect(await onDownload(["presentazione_16_9", "carosello_1_1"])).toEqual({ kind: "pending", ticket: "browser-1" });
    expect(prepareCaseExport).toHaveBeenCalledExactlyOnceWith({ caseId: CASE_ID, formats: ["presentazione_16_9", "carosello_1_1"] });
    expect(startBrowserFile).toHaveBeenCalledExactlyOnceWith(PREPARED);
    pollBrowserFile.mockReturnValueOnce({ kind: "ready", url: "blob:u", fileName: "f.pdf" });
    expect(await onPoll("browser-1")).toEqual({ kind: "ready", url: "blob:u", fileName: "f.pdf" });
    expect(pollBrowserFile).toHaveBeenCalledWith("browser-1");
  });

  it.each([
    ["NOT_APPROVED", dict.download.notApproved],
    ["FORMAT_NOT_IN_REVISION", dict.download.formatMissing],
    ["RENDITION_NOT_READY", dict.download.renditionsNotReady],
    ["FORBIDDEN", dict.download.failed],
  ])("turns %s into the dialog's line, and makes nothing", async (code, message) => {
    prepareCaseExport.mockResolvedValue(refused(code));
    expect(await caseDownload(CASE_ID).onDownload(["presentazione_16_9"])).toEqual({ kind: "refused", message });
    expect(startBrowserFile).not.toHaveBeenCalled();
  });
});
