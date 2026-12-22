import { IDBFactory } from "fake-indexeddb";
import { act, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useToastStore } from "@/components/toastStore";
import { flushQueuedSaves } from "@/features/editor/offlineSync";
import {
  allQueued,
  clearQueued,
  getQueued,
  queueSave,
  resetOfflineQueueForTests,
} from "@/lib/offlineQueue";
import { useDocStore } from "@/store/documentStore";
import { setTitle } from "@/store/topicOps";
import type { SheetContent } from "@/types/sheet";
import { openEditor, saved } from "./editorHarness";
import { sheetFrom } from "./fixtures";
import { mockFetch } from "./utils";

const doc = () => useDocStore.getState();
const titled = (title: string): SheetContent => {
  const s = sheetFrom({ A: {}, B: {} }, "Trip");
  setTitle(s, "A", title);
  return s;
};

beforeEach(() => {
  vi.stubGlobal("indexedDB", new IDBFactory());
  resetOfflineQueueForTests();
});

describe("offline queue (IndexedDB)", () => {
  it("keeps the latest save per sheet and forgets it when cleared", async () => {
    await queueSave({ sheetId: "s1", mapId: "m1", content: titled("one"), revision: 3 });
    await queueSave({ sheetId: "s1", mapId: "m1", content: titled("two"), revision: 3 });
    await queueSave({ sheetId: "s2", mapId: "m1", content: titled("x"), revision: 1 });
    expect((await getQueued("s1"))?.content.topics.A?.title).toBe("two");
    expect(await allQueued()).toHaveLength(2);
    await clearQueued("s1");
    expect(await getQueued("s1")).toBeUndefined();
  });

  it("is a quiet no-op without IndexedDB", async () => {
    vi.stubGlobal("indexedDB", undefined);
    resetOfflineQueueForTests();
    await queueSave({ sheetId: "s1", mapId: "m1", content: titled("one"), revision: 1 });
    expect(await getQueued("s1")).toBeUndefined();
    expect(await allQueued()).toEqual([]);
  });

  it("sends queued saves for other sheets, keeping conflicts and the open sheet", async () => {
    for (const id of ["s2", "s3", "s4", "open"]) {
      await queueSave({ sheetId: id, mapId: "m1", content: titled(id), revision: 2 });
    }
    const fetch = mockFetch((url) => {
      if (url.endsWith("/sheets/s2")) return { status: 200, body: { revision: 3, updated_at: "" } };
      if (url.endsWith("/sheets/s3")) return { status: 409, body: { error: { code: "conflict" } } };
      if (url.endsWith("/sheets/s4")) return { status: 404 };
      return { status: 500 };
    });
    expect(await flushQueuedSaves("open")).toBe(1);
    expect((await allQueued()).map((q) => q.sheetId).sort()).toEqual(["open", "s3"]);
    expect(fetch.mock.calls.some(([u]) => String(u).endsWith("/sheets/open"))).toBe(false);
  });
});

describe("editor and the offline queue", () => {
  it("queues edits in IndexedDB while the server can't be reached", async () => {
    let down = true;
    await openEditor(undefined, (url, init) =>
      down && url.endsWith("/sheets/s1") && init?.method === "PUT" ? { status: 503 } : null,
    );
    act(() => void doc().commit("Edit", (d) => setTitle(d, "A", "Written offline")));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(/Offline/), {
      timeout: 4000,
    });
    await waitFor(async () =>
      expect((await getQueued("s1"))?.content.topics.A?.title).toBe("Written offline"),
    );
    // Back online: the retry saves it and the queue is cleared.
    down = false;
    act(() => void window.dispatchEvent(new Event("online")));
    await waitFor(() => expect(saved.at(-1)?.content.topics.A?.title).toBe("Written offline"));
    await waitFor(async () => expect(await getQueued("s1")).toBeUndefined());
  });

  it("restores a queued save when the sheet is opened, as one undo step", async () => {
    await queueSave({ sheetId: "s1", mapId: "m1", content: titled("From last time"), revision: 1 });
    await openEditor(sheetFrom({ A: {}, B: {} }, "Trip"));
    await waitFor(() => expect(doc().sheet?.topics.A?.title).toBe("From last time"));
    await waitFor(() =>
      expect(useToastStore.getState().toasts.map((t) => t.message)).toContain(
        "Restored changes you made while offline",
      ),
    );
    await waitFor(() => expect(saved.at(-1)?.content.topics.A?.title).toBe("From last time"), {
      timeout: 4000,
    });
    expect(saved.at(-1)?.revision).toBe(1);
    act(() => doc().undo());
    expect(doc().sheet?.topics.A?.title).toBe("A");
  });

  it("saves against the queued revision, so newer server changes raise a conflict", async () => {
    await queueSave({ sheetId: "s1", mapId: "m1", content: titled("Old base"), revision: 0 });
    await openEditor(sheetFrom({ A: {}, B: {} }, "Trip"), (url, init) =>
      url.endsWith("/sheets/s1") && init?.method === "PUT"
        ? { status: 409, body: { error: { code: "conflict", message: "Changed elsewhere" } } }
        : null,
    );
    await waitFor(() => expect(doc().sheet?.topics.A?.title).toBe("Old base"));
    expect(
      await screen.findByRole(
        "dialog",
        { name: "This map was changed elsewhere" },
        { timeout: 4000 },
      ),
    ).toBeInTheDocument();
  });
});
