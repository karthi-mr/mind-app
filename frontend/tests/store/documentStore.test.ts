import { beforeEach, describe, expect, it } from "vitest";
import { HISTORY_LIMIT, useDocStore } from "@/store/documentStore";
import { addChild, setTitle } from "@/store/topicOps";
import { sheetFrom } from "../fixtures";

const store = () => useDocStore.getState();

beforeEach(() => {
  store().load({ mapId: "m", sheetId: "s", sheet: sheetFrom({ A: {} }), revision: 1 });
});

describe("document store", () => {
  it("selects the root on load", () => {
    expect(store().selection).toEqual(["t_root"]);
    expect(store().changeId).toBe(0);
  });

  it("commits changes and undoes/redoes them with selection", () => {
    store().commit("Add", (d) => addChild(d, "A", "N", "New"), ["N"]);
    expect(store().sheet?.topics.N?.title).toBe("New");
    expect(store().selection).toEqual(["N"]);
    expect(store().changeId).toBe(1);

    store().undo();
    expect(store().sheet?.topics.N).toBeUndefined();
    expect(store().selection).toEqual(["t_root"]);
    expect(store().changeId).toBe(2);

    store().redo();
    expect(store().sheet?.topics.N?.title).toBe("New");
    expect(store().selection).toEqual(["N"]);
  });

  it("does not record no-op commits", () => {
    expect(store().commit("Nothing", () => {})).toBe(false);
    expect(store().past).toHaveLength(0);
    expect(store().changeId).toBe(0);
  });

  it("clears redo after a new change", () => {
    store().commit("1", (d) => setTitle(d, "A", "one"));
    store().undo();
    store().commit("2", (d) => setTitle(d, "A", "two"));
    expect(store().future).toHaveLength(0);
  });

  it("keeps at most HISTORY_LIMIT entries", () => {
    for (let i = 0; i < HISTORY_LIMIT + 25; i++)
      store().commit(`e${i}`, (d) => setTitle(d, "A", `t${i}`));
    expect(store().past).toHaveLength(HISTORY_LIMIT);
    for (let i = 0; i < HISTORY_LIMIT + 25; i++) store().undo();
    // The oldest 25 changes can no longer be undone.
    expect(store().sheet?.topics.A?.title).toBe("t24");
  });

  it("does not mutate the previous state", () => {
    const before = store().sheet;
    store().commit("Edit", (d) => setTitle(d, "A", "changed"));
    expect(before?.topics.A?.title).toBe("A");
  });

  it("toggles and adds to the selection", () => {
    store().select(["A"], "add");
    expect(store().selection).toEqual(["t_root", "A"]);
    store().select(["t_root"], "toggle");
    expect(store().selection).toEqual(["A"]);
  });
});

describe("history coalescing", () => {
  it("merges rapid edits with the same key into one undo step", () => {
    const store = useDocStore.getState();
    store.load({ mapId: "m", sheetId: "s", sheet: sheetFrom({ A: {} }), revision: 1 });
    for (const title of ["H", "He", "Hel", "Hello"]) {
      useDocStore.getState().commit(
        "Type",
        (d) => {
          (d.topics.A as { title: string }).title = title;
        },
        undefined,
        { coalesce: "title:A" },
      );
    }
    useDocStore.getState().commit("Other", (d) => {
      (d.topics.A as { collapsed: boolean }).collapsed = true;
    });
    expect(useDocStore.getState().past).toHaveLength(2);
    useDocStore.getState().undo();
    useDocStore.getState().undo();
    expect(useDocStore.getState().sheet?.topics.A?.title).toBe("A");
    useDocStore.getState().redo();
    expect(useDocStore.getState().sheet?.topics.A?.title).toBe("Hello");
  });

  it("starts a new step for a different key", () => {
    useDocStore
      .getState()
      .load({ mapId: "m", sheetId: "s", sheet: sheetFrom({ A: {}, B: {} }), revision: 1 });
    const set = (id: "A" | "B", v: string) =>
      useDocStore.getState().commit(
        "Type",
        (d) => {
          (d.topics[id] as { title: string }).title = v;
        },
        undefined,
        { coalesce: `title:${id}` },
      );
    set("A", "x");
    set("B", "y");
    set("A", "z");
    expect(useDocStore.getState().past).toHaveLength(3);
  });
});
