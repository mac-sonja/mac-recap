import type { DownloadPoll } from "@/app/_components/download-button";
import type { PreparedExport } from "@/modules/rendering";
import { makeExportFile } from "./make-file";

/** How long a made file's link stays usable after it is handed to the browser's downloads. */
const LINK_LIFETIME_MS = 60_000;

type Made = { state: "working" } | { state: "ready"; url: string; fileName: string } | { state: "failed" };

const made = new Map<string, Made>();
let counter = 0;

/**
 * Starts making `prepared`'s file in this browser (owner 2026-12-11: no worker) and returns
 * its ticket at once, so the dialog closes and the pill says it is working while the pages are
 * drawn; `pollBrowserFile` answers for it as the server's poll did for a job.
 */
export function startBrowserFile(prepared: PreparedExport): string {
  const ticket = `browser-${Date.now()}-${++counter}`;
  made.set(ticket, { state: "working" });
  makeExportFile(prepared).then(
    ({ blob, fileName }) => made.set(ticket, { state: "ready", url: URL.createObjectURL(blob), fileName }),
    (error: unknown) => {
      // The toast says it didn't finish; the reason stays in the console for whoever looks.
      console.warn("browser export failed", error);
      made.set(ticket, { state: "failed" });
    },
  );
  return ticket;
}

/** Where a browser-made file stands: working, ready (once; its link lives a minute), or failed. */
export function pollBrowserFile(ticket: string): DownloadPoll {
  const entry = made.get(ticket);
  if (entry === undefined || entry.state === "failed") {
    made.delete(ticket);
    return { kind: "failed" };
  }
  if (entry.state === "working") return { kind: "pending" };
  made.delete(ticket);
  setTimeout(() => URL.revokeObjectURL(entry.url), LINK_LIFETIME_MS);
  return { kind: "ready", url: entry.url, fileName: entry.fileName };
}
