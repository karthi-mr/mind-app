import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/api/client";
import { AUTOSAVE_DELAY, SaveController, type SaveStatus } from "@/features/editor/saveController";
import { blankSheet } from "@/store/topicOps";

function setup(save: (rev: number) => Promise<{ revision: number }>) {
  const doc = { content: blankSheet(), revision: 1, changeId: 0 };
  const statuses: SaveStatus[] = [];
  const saveSpy = vi.fn((_c: unknown, rev: number) => save(rev));
  const ctl = new SaveController({
    snapshot: () => ({ ...doc }),
    save: saveSpy,
    onSaved: (rev) => {
      doc.revision = rev;
    },
    onStatus: (s) => statuses.push(s),
  });
  const edit = () => {
    doc.changeId += 1;
    ctl.notifyChange();
  };
  return { doc, ctl, statuses, saveSpy, edit };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("SaveController", () => {
  it("debounces edits into one save", async () => {
    const t = setup(async (rev) => ({ revision: rev + 1 }));
    t.edit();
    await vi.advanceTimersByTimeAsync(1000);
    t.edit();
    await vi.advanceTimersByTimeAsync(1000);
    expect(t.saveSpy).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY);
    expect(t.saveSpy).toHaveBeenCalledTimes(1);
    expect(t.doc.revision).toBe(2);
    expect(t.statuses.at(-1)).toBe("saved");
  });

  it("saves edits made during a request afterwards, with the new revision", async () => {
    let release!: () => void;
    const t = setup(
      (rev) =>
        new Promise((resolve) => {
          release = () => resolve({ revision: rev + 1 });
        }),
    );
    t.edit();
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY);
    expect(t.saveSpy).toHaveBeenCalledTimes(1);
    t.edit(); // while the first save is in flight
    release();
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY);
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect(t.saveSpy).toHaveBeenCalledTimes(2);
    expect(t.saveSpy.mock.calls[1]?.[1]).toBe(2);
    expect(t.ctl.hasUnsavedChanges()).toBe(false);
  });

  it("stops on a 409 conflict until resolved", async () => {
    let conflict = true;
    const t = setup(async (rev) => {
      if (conflict) throw new ApiError(409, "revision_conflict", "changed");
      return { revision: rev + 1 };
    });
    t.edit();
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY);
    expect(t.statuses.at(-1)).toBe("conflict");
    t.edit();
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY * 3);
    expect(t.saveSpy).toHaveBeenCalledTimes(1);

    conflict = false;
    t.doc.revision = 7; // keep mine: adopt the server's revision, then push
    await t.ctl.resolveConflictKeepMine();
    expect(t.saveSpy).toHaveBeenLastCalledWith(expect.anything(), 7);
    expect(t.statuses.at(-1)).toBe("saved");
  });

  it("queues and retries with backoff while offline", async () => {
    let online = false;
    const t = setup(async (rev) => {
      if (!online) throw new TypeError("Failed to fetch");
      return { revision: rev + 1 };
    });
    t.edit();
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY);
    expect(t.statuses.at(-1)).toBe("offline");
    await vi.advanceTimersByTimeAsync(2000); // first retry
    expect(t.saveSpy).toHaveBeenCalledTimes(2);
    online = true;
    await vi.advanceTimersByTimeAsync(4000); // second retry (backoff doubled)
    expect(t.saveSpy).toHaveBeenCalledTimes(3);
    expect(t.statuses.at(-1)).toBe("saved");
  });

  it("does not retry validation errors", async () => {
    const t = setup(async () => {
      throw new ApiError(422, "validation_error", "bad content");
    });
    t.edit();
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY * 10);
    expect(t.saveSpy).toHaveBeenCalledTimes(1);
    expect(t.statuses.at(-1)).toBe("error");
  });

  it("does nothing when there is nothing new", async () => {
    const t = setup(async (rev) => ({ revision: rev + 1 }));
    await t.ctl.flush();
    expect(t.saveSpy).not.toHaveBeenCalled();
  });

  it("settle() waits for a save already running and saves edits made during it", async () => {
    const gate: { release?: () => void } = {};
    const t = setup(
      (rev) =>
        new Promise((resolve) => {
          gate.release = () => resolve({ revision: rev + 1 });
        }),
    );
    t.edit();
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY);
    expect(t.saveSpy).toHaveBeenCalledTimes(1); // first save in flight
    t.edit(); // an edit while it runs
    let settled: boolean | null = null;
    void t.ctl.settle().then((ok) => {
      settled = ok;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBeNull();
    gate.release?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(t.saveSpy).toHaveBeenCalledTimes(2); // the later edit is saved too
    gate.release?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(true);
    expect(t.ctl.hasUnsavedChanges()).toBe(false);
  });

  it("settle() reports false when the save fails", async () => {
    const t = setup(() => Promise.reject(new ApiError(409, "revision_conflict", "Conflict")));
    t.edit();
    expect(await t.ctl.settle()).toBe(false);
    expect(t.statuses.at(-1)).toBe("conflict");
  });
});
