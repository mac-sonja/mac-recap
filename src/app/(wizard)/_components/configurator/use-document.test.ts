// @vitest-environment happy-dom
import { act, cleanup, renderHook } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/app/_lib/action-result";
import type { Page } from "@/modules/generation";
import { DEBOUNCE_MS } from "../use-autosave-fields";
import { BANNER_AFTER, HISTORY_LIMIT, RETRY_DELAYS_MS, useDocument, type Formats, type SaveInput, type UseDocumentOptions } from "./use-document";

const page = (name: string) => ({ pageKey: "cover", name }) as unknown as Page;
const formatsNamed = (name: string): Formats => ({ presentazione_16_9: [page(name)], carosello_1_1: [], video_9_16: [] });
const START = formatsNamed("start");

type Save = (input: SaveInput) => Promise<ActionResult<{ version: number }>>;
const okSave: Save = async (input) => ({ ok: true, value: { version: input.expectedVersion + 1 } });
const refused = (code: string, status = 409): ActionResult<never> => ({ ok: false, status, error: { code, message: "m" } });

function setup(over: Partial<UseDocumentOptions> = {}) {
  const save = vi.fn<Save>(okSave);
  const onStale = vi.fn();
  const options: UseDocumentOptions = {
    subject: { kind: "case", id: "aaaaaaaa-0000-4000-8000-000000000001" },
    revision: { id: "dddddddd-0000-4000-8000-000000000001", version: 4, editable: true },
    base: { schemaVersion: 2, kind: "case_history", template: "mac-case@1" },
    initial: START,
    save,
    onStale,
    ...over,
  };
  const hook = renderHook(() => useDocument(options));
  return { hook, save: options.save as typeof save, onStale };
}

/** Lets pending timers and the save promise chain run. */
async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useDocument", () => {
  it("still saves and settles under StrictMode, whose extra effect cleanup must not stop it", async () => {
    const save = vi.fn<Save>(okSave);
    const hook = renderHook(
      () =>
        useDocument({
          subject: { kind: "case", id: "aaaaaaaa-0000-4000-8000-000000000001" },
          revision: { id: "dddddddd-0000-4000-8000-000000000001", version: 4, editable: true },
          base: { schemaVersion: 2, kind: "case_history", template: "mac-case@1" },
          initial: START,
          save,
          onStale: vi.fn(),
        }),
      { wrapper: StrictMode },
    );
    // Nothing edited: Approva's settle finds the server holding what is shown.
    await act(async () => expect(await hook.result.current.settle()).toBe(true));
    act(() => hook.result.current.change(formatsNamed("a"), "presentazione_16_9"));
    await advance(DEBOUNCE_MS);
    expect(save).toHaveBeenCalledTimes(1);
    expect(hook.result.current.save).toBe("saved");
  });

  it("saves the whole document after the debounce with the version, then the returned one", async () => {
    const { hook, save } = setup();
    act(() => hook.result.current.change(formatsNamed("a"), "presentazione_16_9"));
    expect(save).not.toHaveBeenCalled();
    // Waiting for the debounce already reads Salvataggio….
    expect(hook.result.current.save).toBe("saving");
    await advance(DEBOUNCE_MS);
    expect(save).toHaveBeenCalledWith({
      caseId: "aaaaaaaa-0000-4000-8000-000000000001",
      revisionId: "dddddddd-0000-4000-8000-000000000001",
      doc: { schemaVersion: 2, kind: "case_history", template: "mac-case@1", formats: { presentazione_16_9: { pages: [page("a")] }, carosello_1_1: { pages: [] }, video_9_16: { pages: [] } } },
      expectedVersion: 4,
    });
    expect(hook.result.current.save).toBe("saved");
    act(() => hook.result.current.change(formatsNamed("b"), "presentazione_16_9"));
    act(() => hook.result.current.flush());
    await advance(0);
    expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ expectedVersion: 5 }));
  });

  it("shows Salvataggio… while a save runs and sends edits made meanwhile right after it, one at a time", async () => {
    let finish: (value: ActionResult<{ version: number }>) => void = () => {};
    const save = vi.fn<Save>().mockImplementationOnce(() => new Promise((resolve) => (finish = resolve))).mockImplementation(okSave);
    const { hook } = setup({ save });
    act(() => hook.result.current.change(formatsNamed("a"), "presentazione_16_9"));
    await advance(DEBOUNCE_MS);
    expect(hook.result.current.save).toBe("saving");
    act(() => hook.result.current.change(formatsNamed("b"), "presentazione_16_9"));
    await advance(DEBOUNCE_MS);
    expect(save).toHaveBeenCalledTimes(1);
    await act(async () => finish({ ok: true, value: { version: 5 } }));
    await advance(0);
    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls[1]![0]).toMatchObject({ expectedVersion: 5, doc: { formats: { presentazione_16_9: { pages: [page("b")] } } } });
    expect(hook.result.current.save).toBe("saved");
  });

  it("retries a failed save with backoff, shows the banner after 3 failures and clears it on success", async () => {
    const save = vi.fn<Save>().mockRejectedValue(new Error("offline"));
    const { hook } = setup({ save });
    act(() => hook.result.current.change(formatsNamed("a"), "presentazione_16_9"));
    await advance(DEBOUNCE_MS);
    expect(hook.result.current.save).toBe("retrying");
    expect(hook.result.current.banner).toBe(false);
    await advance(RETRY_DELAYS_MS[0]);
    await advance(RETRY_DELAYS_MS[1]);
    expect(save).toHaveBeenCalledTimes(BANNER_AFTER);
    expect(hook.result.current.banner).toBe(true);
    // A server failure that isn't stale or about the document counts as a failure too.
    save.mockResolvedValueOnce(refused("REVISION_WRITE_FAILED", 500));
    await advance(RETRY_DELAYS_MS[2]);
    expect(save).toHaveBeenCalledTimes(4);
    save.mockImplementation(okSave);
    await advance(RETRY_DELAYS_MS[3] - 1);
    expect(save).toHaveBeenCalledTimes(4);
    await advance(1);
    expect(save).toHaveBeenCalledTimes(5);
    expect(hook.result.current).toMatchObject({ save: "saved", banner: false });
  });

  it.each(["STALE_REVISION", "STALE_HEAD", "REVISION_NOT_WRITABLE", "CASE_NOT_EDITABLE", "NOT_FOUND"])("reloads on %s and never retries", async (code) => {
    const save = vi.fn<Save>().mockResolvedValue(refused(code));
    const { hook, onStale } = setup({ save });
    act(() => hook.result.current.change(formatsNamed("a"), "presentazione_16_9"));
    await advance(DEBOUNCE_MS);
    expect(onStale).toHaveBeenCalledTimes(1);
    await advance(60_000);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("makes one undo step per group, switches back to the format it changed, and saves an undo", async () => {
    const { hook, save } = setup();
    act(() => hook.result.current.change(formatsNamed("a"), "presentazione_16_9", "s1"));
    act(() => hook.result.current.change(formatsNamed("ab"), "presentazione_16_9", "s1"));
    act(() => hook.result.current.change({ ...formatsNamed("ab"), carosello_1_1: [page("c")] }, "carosello_1_1"));
    expect(hook.result.current.canUndo).toBe(true);
    let changed: string | undefined;
    act(() => {
      changed = hook.result.current.undo();
    });
    expect(changed).toBe("carosello_1_1");
    act(() => {
      changed = hook.result.current.undo();
    });
    expect(changed).toBe("presentazione_16_9");
    expect(hook.result.current.formats).toBe(START);
    expect(hook.result.current).toMatchObject({ canUndo: false, canRedo: true });
    act(() => {
      changed = hook.result.current.redo();
    });
    expect(hook.result.current.formats).toEqual(formatsNamed("ab"));
    await advance(DEBOUNCE_MS);
    expect(save.mock.calls.at(-1)![0].doc.formats.presentazione_16_9.pages).toEqual([page("ab")]);
  });

  it("keeps at most HISTORY_LIMIT steps", () => {
    const { hook } = setup();
    for (let i = 0; i < HISTORY_LIMIT + 5; i++) act(() => hook.result.current.change(formatsNamed(`v${i}`), "presentazione_16_9"));
    let undone = 0;
    act(() => {
      while (hook.result.current.undo() !== undefined) undone++;
    });
    expect(undone).toBe(HISTORY_LIMIT);
  });

  it("saves nothing for a revision that isn't editable", async () => {
    const { hook, save } = setup({ revision: { id: "dddddddd-0000-4000-8000-000000000001", version: 4, editable: false } });
    act(() => hook.result.current.change(formatsNamed("a"), "presentazione_16_9"));
    await advance(DEBOUNCE_MS);
    expect(save).not.toHaveBeenCalled();
  });

  it("reads Salvato again when an edit is undone back to what the server holds", async () => {
    const { hook, save } = setup();
    act(() => hook.result.current.change(formatsNamed("a"), "presentazione_16_9"));
    expect(hook.result.current.save).toBe("saving");
    act(() => {
      hook.result.current.undo();
    });
    await advance(DEBOUNCE_MS);
    expect(save).not.toHaveBeenCalled();
    expect(hook.result.current.save).toBe("saved");
  });

  it.each(["DOCUMENT_INVALID", "ASSET_NOT_ALLOWED", "INVALID_INPUT"])("does not retry a %s refusal; the next edit tries again", async (code) => {
    const save = vi.fn<Save>().mockResolvedValueOnce(refused(code, 400)).mockImplementation(okSave);
    const { hook } = setup({ save });
    act(() => hook.result.current.change(formatsNamed("a"), "presentazione_16_9"));
    await advance(DEBOUNCE_MS);
    expect(hook.result.current).toMatchObject({ save: "retrying", banner: true });
    await advance(60_000);
    expect(save).toHaveBeenCalledTimes(1);
    act(() => hook.result.current.change(formatsNamed("b"), "presentazione_16_9"));
    await advance(DEBOUNCE_MS);
    expect(save).toHaveBeenCalledTimes(2);
    expect(hook.result.current).toMatchObject({ save: "saved", banner: false });
  });

  it("keeps the files an ASSET_NOT_ALLOWED save was refused for until a save goes through", async () => {
    const refusedFor = { ok: false as const, status: 400, error: { code: "ASSET_NOT_ALLOWED", message: "m", assetIds: ["a1"] } };
    const save = vi.fn<Save>().mockResolvedValueOnce(refusedFor).mockImplementation(okSave);
    const { hook } = setup({ save });
    expect(hook.result.current.refused).toBeNull();
    act(() => hook.result.current.change(formatsNamed("a"), "presentazione_16_9"));
    await advance(DEBOUNCE_MS);
    expect(hook.result.current.refused).toEqual(["a1"]);
    act(() => hook.result.current.change(formatsNamed("b"), "presentazione_16_9"));
    await advance(DEBOUNCE_MS);
    expect(hook.result.current.refused).toBeNull();
  });

  it("drops the refused files at a failure for another reason, and when the refusal names none", async () => {
    const named = { ok: false as const, status: 400, error: { code: "ASSET_NOT_ALLOWED", message: "m", assetIds: ["a1"] } };
    const unnamed = { ok: false as const, status: 400, error: { code: "ASSET_NOT_ALLOWED", message: "m" } };
    const save = vi.fn<Save>().mockResolvedValueOnce(named).mockResolvedValueOnce(refused("DOCUMENT_INVALID", 400)).mockResolvedValueOnce(unnamed).mockImplementation(okSave);
    const { hook } = setup({ save });
    for (const [name, expected] of [["a", ["a1"]], ["b", null], ["c", null]] as const) {
      act(() => hook.result.current.change(formatsNamed(name), "presentazione_16_9"));
      await advance(DEBOUNCE_MS);
      expect(hook.result.current.refused).toEqual(expected);
    }
    expect(hook.result.current.banner).toBe(true);
  });

  it("asks before the tab closes while an edit is unsaved, and not once it is saved", async () => {
    const { hook } = setup();
    const unload = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(unload()).toBe(false);
    act(() => hook.result.current.change(formatsNamed("a"), "presentazione_16_9"));
    expect(unload()).toBe(true);
    await advance(DEBOUNCE_MS);
    expect(unload()).toBe(false);
  });

  it("sends an edit still waiting for its debounce when it unmounts (leaving in the app)", () => {
    const { hook, save } = setup();
    act(() => hook.result.current.change(formatsNamed("a"), "presentazione_16_9"));
    hook.unmount();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0]![0].doc.formats.presentazione_16_9.pages).toEqual([page("a")]);
  });

  it("does not reload or retry after it unmounts with a save in flight", async () => {
    let finish: (value: ActionResult<{ version: number }>) => void = () => {};
    const save = vi.fn<Save>().mockImplementation(() => new Promise((resolve) => (finish = resolve)));
    const { hook, onStale } = setup({ save });
    act(() => hook.result.current.change(formatsNamed("a"), "presentazione_16_9"));
    await advance(DEBOUNCE_MS);
    hook.unmount();
    await act(async () => finish(refused("STALE_REVISION")));
    await advance(60_000);
    expect(onStale).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledTimes(1);
  });
});

describe("useDocument on an approved client intro (Story 4.11b)", () => {
  const INTRO = "44444444-0000-4000-8000-000000000001";
  const APPROVED = "dddddddd-0000-4000-8000-000000000001";
  const COPY = "dddddddd-0000-4000-8000-000000000002";
  type Fork = NonNullable<UseDocumentOptions["fork"]>;
  const fresh: Fork = async (input) => ({ ok: true, value: { revisionId: COPY, version: 0, headVersion: input.expectedHeadVersion + 1 } });
  const approvedIntro = (fork: Fork) =>
    setup({
      subject: { kind: "client_intro", id: INTRO, clientId: "cccccccc-0000-4000-8000-000000000001" },
      base: { schemaVersion: 2, kind: "client_intro", template: "mac-client@1" },
      revision: { id: APPROVED, version: 2, editable: true, fork: true },
      headVersion: 3,
      fork,
    });

  it("the first save forks by clientIntroId, then saves to the copy", async () => {
    const fork = vi.fn<Fork>(fresh);
    const { hook, save } = approvedIntro(fork);
    act(() => hook.result.current.change(formatsNamed("a"), "presentazione_16_9"));
    await advance(DEBOUNCE_MS);
    expect(fork).toHaveBeenCalledExactlyOnceWith({ clientIntroId: INTRO, expectedHeadVersion: 3 });
    expect(save).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ clientIntroId: INTRO, revisionId: COPY, expectedVersion: 0 }));
    expect(hook.result.current.forkPending).toBe(false);
  });

  it("an edit pending at unmount forks by clientIntroId, then saves to the copy", async () => {
    const fork = vi.fn<Fork>(fresh);
    const { hook, save } = approvedIntro(fork);
    act(() => hook.result.current.change(formatsNamed("a"), "presentazione_16_9"));
    hook.unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(fork).toHaveBeenCalledExactlyOnceWith({ clientIntroId: INTRO, expectedHeadVersion: 3 });
    expect(save).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ clientIntroId: INTRO, revisionId: COPY, expectedVersion: 0 }));
  });
});

describe("useDocument on an approved case (Story 4.9)", () => {
  const CASE = "aaaaaaaa-0000-4000-8000-000000000001";
  const APPROVED = "dddddddd-0000-4000-8000-000000000001";
  const COPY = "dddddddd-0000-4000-8000-000000000002";
  type Fork = NonNullable<UseDocumentOptions["fork"]>;
  const fresh: Fork = async (input) => ({ ok: true, value: { revisionId: COPY, version: 0, headVersion: input.expectedHeadVersion + 1 } });
  const approved = (over: Partial<UseDocumentOptions> = {}) =>
    setup({ revision: { id: APPROVED, version: 2, editable: true, fork: true }, headVersion: 7, fork: vi.fn<Fork>(fresh), ...over });

  it("an edit pending at unmount forks, then saves to the copy's id and version", async () => {
    const fork = vi.fn<Fork>(fresh);
    const { hook, save } = approved({ fork });
    act(() => hook.result.current.change(formatsNamed("a"), "presentazione_16_9"));
    hook.unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(fork).toHaveBeenCalledExactlyOnceWith({ caseId: CASE, expectedHeadVersion: 7 });
    expect(save).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ revisionId: COPY, expectedVersion: 0 }));
  });

  it("after a completed fork, an edit pending at unmount saves to the copy without forking again", async () => {
    const fork = vi.fn<Fork>(fresh);
    const { hook, save } = approved({ fork });
    act(() => hook.result.current.change(formatsNamed("a"), "presentazione_16_9"));
    await advance(DEBOUNCE_MS);
    act(() => hook.result.current.change(formatsNamed("b"), "presentazione_16_9"));
    hook.unmount();
    await advance(0);
    expect(fork).toHaveBeenCalledTimes(1);
    expect(save.mock.calls.map((call) => [call[0].revisionId, call[0].expectedVersion])).toEqual([
      [COPY, 0],
      [COPY, 1],
    ]);
  });

  it.each([
    ["with edits (version > 0)", { revisionId: COPY, version: 3, headVersion: 8 }],
    ["made before this tab's head version moved", { revisionId: COPY, version: 0, headVersion: 9 }],
  ])("a fork that returns another session's copy %s reloads and saves nothing", async (_name, value) => {
    const { hook, save, onStale } = approved({ fork: vi.fn<Fork>(async () => ({ ok: true, value })) });
    act(() => hook.result.current.change(formatsNamed("a"), "presentazione_16_9"));
    await advance(DEBOUNCE_MS);
    expect(onStale).toHaveBeenCalledTimes(1);
    expect(save).not.toHaveBeenCalled();
    hook.unmount();
    await advance(0);
    expect(save).not.toHaveBeenCalled();
  });

  it("follows a new headVersion prop after a refresh", async () => {
    const fork = vi.fn<Fork>(fresh);
    const options = (headVersion: number): UseDocumentOptions => ({
      subject: { kind: "case", id: CASE },
      revision: { id: APPROVED, version: 2, editable: true, fork: true },
      base: { schemaVersion: 2, kind: "case_history", template: "mac-case@1" },
      initial: START,
      save: vi.fn<Save>(okSave),
      onStale: vi.fn(),
      fork,
      headVersion,
    });
    const hook = renderHook((props: UseDocumentOptions) => useDocument(props), { initialProps: options(7) });
    expect(hook.result.current.headVersion()).toBe(7);
    hook.rerender(options(9));
    expect(hook.result.current.headVersion()).toBe(9);
    act(() => hook.result.current.change(formatsNamed("a"), "presentazione_16_9"));
    await advance(DEBOUNCE_MS);
    expect(fork).toHaveBeenCalledWith({ caseId: CASE, expectedHeadVersion: 9 });
    expect(hook.result.current.headVersion()).toBe(10);
    // The same prop again keeps the fork's newer head version.
    hook.rerender(options(9));
    expect(hook.result.current.headVersion()).toBe(10);
  });

  it("stop ends saving: an edit after it is never sent", async () => {
    const { hook, save } = approved({ revision: { id: COPY, version: 1, editable: true } });
    act(() => hook.result.current.stop());
    act(() => hook.result.current.change(formatsNamed("a"), "presentazione_16_9"));
    await advance(DEBOUNCE_MS);
    hook.unmount();
    await advance(0);
    expect(save).not.toHaveBeenCalled();
  });
});

describe("a client's intro (Story 4.11a)", () => {
  it("saves named by clientIntroId, never caseId", async () => {
    const { hook, save } = setup({ subject: { kind: "client_intro", id: "44444444-0000-4000-8000-000000000001", clientId: "cccccccc-0000-4000-8000-000000000001" } });
    act(() => hook.result.current.change(formatsNamed("a"), "presentazione_16_9"));
    await advance(DEBOUNCE_MS);
    expect(save).toHaveBeenCalledTimes(1);
    const sent = save.mock.calls[0]![0];
    expect(sent).toMatchObject({ clientIntroId: "44444444-0000-4000-8000-000000000001", revisionId: "dddddddd-0000-4000-8000-000000000001", expectedVersion: 4 });
    expect("caseId" in sent).toBe(false);
  });
});
