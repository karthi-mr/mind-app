import { act, fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { advance, loadProgress, nextProgress, studyCards } from "@/features/study/study";
import { startStudy } from "@/features/views/viewCommands";
import { useDocStore } from "@/store/documentStore";
import { openEditor } from "./editorHarness";
import { sheetFrom } from "./fixtures";

beforeEach(() => localStorage.clear());

const cells = () => sheetFrom({ Cell: { Nucleus: {}, Membrane: {} }, Leaf: {} }, "Biology");

describe("flashcards", () => {
  it("makes a card of every topic with subtopics or notes", () => {
    const s = cells();
    s.topics["Leaf"]!.notes = { html: "<p>Green</p>", text: "Green" };
    const cards = studyCards(s, s.rootTopicId);
    expect(cards.map((c) => c.question)).toEqual(["Biology", "Cell", "Leaf"]);
    expect(cards[1]).toMatchObject({ path: ["Biology"], answers: ["Nucleus", "Membrane"] });
    expect(cards[2]).toMatchObject({ answers: [], notes: "Green" });
    expect(studyCards(s, "Cell")).toHaveLength(1);
  });

  it("waits longer each time a card is known, and starts over when missed", () => {
    let p = nextProgress(undefined, true, "2026-01-30");
    expect(p).toEqual({ streak: 1, due: "2026-01-31" });
    p = nextProgress(p, true, "2026-01-31");
    expect(p).toEqual({ streak: 2, due: "2026-02-02" });
    expect(nextProgress({ streak: 50, due: "" }, true, "2026-01-01").due).toBe("2026-02-02");
    expect(nextProgress(p, false, "2026-02-02")).toEqual({ streak: 0, due: "2026-02-02" });
  });

  it("brings a missed card back a few cards later", () => {
    expect(advance(["a", "b", "c", "d", "e"], false)).toEqual(["b", "c", "d", "a", "e"]);
    expect(advance(["a"], false)).toEqual(["a"]);
    expect(advance(["a", "b"], true)).toEqual(["b"]);
  });

  it("ignores broken saved progress", () => {
    localStorage.setItem("mf-study:s1", "not json");
    expect(loadProgress("s1")).toEqual({});
  });

  it("goes through a branch with the keyboard and remembers it", async () => {
    await openEditor(cells());
    act(() => {
      useDocStore.getState().select(["Cell"]);
      startStudy();
    });
    const dialog = await screen.findByRole("dialog", { name: "Study: Cell" });
    expect(dialog).not.toHaveTextContent("Nucleus");
    fireEvent.keyDown(dialog, { key: "2" }); // can't grade before seeing the answer
    fireEvent.keyDown(dialog, { key: " " });
    expect(dialog).toHaveTextContent("Nucleus");
    fireEvent.keyDown(dialog, { key: "1" });
    expect(dialog).not.toHaveTextContent("Nucleus");
    fireEvent.keyDown(dialog, { key: " " });
    fireEvent.keyDown(dialog, { key: "2" });
    expect(dialog).toHaveTextContent("Done for now");
    expect(loadProgress("s1")["Cell"]!.streak).toBe(1);
    await userEvent.click(screen.getByRole("button", { name: /^Study all/ }));
    // Using the mouse in between doesn't lose the keys, or turn one button into another.
    await userEvent.click(screen.getByRole("button", { name: /^Show answer/ }));
    expect(dialog).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: "2" });
    expect(dialog).toHaveTextContent("Done for now");
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
