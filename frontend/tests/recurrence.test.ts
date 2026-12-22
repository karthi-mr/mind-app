import { describe, expect, it } from "vitest";
import { describeRepeat, rollTask, stepDate } from "@/lib/recurrence";
import { setTask } from "@/store/contentOps";
import type { SheetContent } from "@/types/sheet";

describe("recurring tasks", () => {
  it("steps dates like the server", () => {
    expect(stepDate("2026-01-31", 1, "month")).toBe("2026-02-28");
    expect(stepDate("2024-02-29", 1, "year")).toBe("2025-02-28");
    expect(stepDate("2026-12-30", 3, "day")).toBe("2027-01-02");
    expect(stepDate("2026-03-28", 2, "week")).toBe("2026-04-11");
  });

  it("comes back once after being left overdue, and keeps the start distance", () => {
    const rolled = rollTask(
      {
        done: true,
        progress: 100,
        start: "2026-01-03",
        due: "2026-01-05",
        repeat: { every: 1, unit: "week" },
      },
      "2026-02-01",
    );
    expect(rolled).toMatchObject({
      due: "2026-02-02",
      start: "2026-01-31",
      done: false,
      progress: 0,
    });
    expect(
      rollTask({ done: true, due: "2026-01-31", repeat: { every: 1, unit: "month" } }, "2026-03-15")
        .due,
    ).toBe("2026-03-31");
  });

  it("ticking a recurring task done in the editor moves it on", () => {
    const sheet = {
      topics: {
        r: { id: "r", title: "R", children: ["a"], parentId: null },
        a: {
          id: "a",
          title: "Water plants",
          children: [],
          parentId: "r",
          task: { done: false, due: "2026-12-20", repeat: { every: 3, unit: "day" } },
        },
      },
    } as unknown as SheetContent;
    setTask(sheet, "a", { done: true }, "2026-12-22");
    expect(sheet.topics.a?.task).toMatchObject({ due: "2026-12-23", done: false, progress: 0 });
    // A one-off task is simply done.
    setTask(sheet, "a", { repeat: null });
    setTask(sheet, "a", { done: true }, "2026-12-22");
    expect(sheet.topics.a?.task).toMatchObject({ due: "2026-12-23", done: true, progress: 100 });
    expect(describeRepeat({ every: 2, unit: "month" })).toBe("Every 2 months");
  });
});
