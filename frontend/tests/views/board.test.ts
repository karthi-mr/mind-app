import { describe, expect, it } from "vitest";
import { addBoardTask, boardCards, columnOf, moveToColumn } from "@/features/views/board";
import { sheetFrom } from "../fixtures";

function sheet() {
  const s = sheetFrom({ Build: { Design: {}, Backend: {}, Notes: {} } });
  s.topics.Design!.task = { done: false, progress: 0, due: "2026-12-25", assignee: "Ann" };
  s.topics.Backend!.task = { done: false, progress: 40 };
  s.topics.Build!.task = { done: true, progress: 100 };
  return s;
}

describe("task board", () => {
  it("sorts tasks into columns by progress", () => {
    expect(columnOf({ done: false })).toBe("todo");
    expect(columnOf({ done: false, progress: 30 })).toBe("doing");
    expect(columnOf({ done: false, progress: 100 })).toBe("done");
    expect(columnOf({ done: true, progress: 10 })).toBe("done");
  });

  it("lists only topics with task details, in map order, with their parent", () => {
    const cards = boardCards(sheet());
    expect(cards.map((c) => [c.id, c.column])).toEqual([
      ["Build", "done"],
      ["Design", "todo"],
      ["Backend", "doing"],
    ]);
    expect(cards[1]).toMatchObject({ parent: "Build", due: "2026-12-25", assignee: "Ann" });
    expect(cards[0]!.parent).toBe("Root");
  });

  it("moves cards between columns", () => {
    const s = sheet();
    moveToColumn(s, "Design", "doing");
    expect(s.topics.Design!.task).toMatchObject({ done: false, progress: 50 });
    moveToColumn(s, "Backend", "done");
    expect(s.topics.Backend!.task).toMatchObject({ done: true, progress: 100 });
    moveToColumn(s, "Backend", "doing");
    expect(s.topics.Backend!.task).toMatchObject({ done: false, progress: 50 });
    moveToColumn(s, "Build", "todo");
    expect(s.topics.Build!.task).toMatchObject({ done: false, progress: 0 });
    moveToColumn(s, "Notes", "done");
    expect(s.topics.Notes!.task).toBeFalsy();
  });

  it("adds a new task under the central topic", () => {
    const s = sheet();
    const id = addBoardTask(s, "Write docs");
    expect(s.topics[s.rootTopicId]!.children).toContain(id);
    expect(s.topics[id]).toMatchObject({ title: "Write docs", task: { done: false, progress: 0 } });
    expect(boardCards(s).find((c) => c.id === id)?.column).toBe("todo");
  });
});
