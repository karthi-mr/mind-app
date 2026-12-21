import { describe, expect, it } from "vitest";
import {
  draggedRange,
  fromDay,
  ganttTasks,
  ganttWindow,
  taskRange,
  toDay,
} from "@/features/views/gantt";
import type { Topic } from "@/types/sheet";
import { sheetFrom } from "../fixtures";

describe("gantt dates", () => {
  it("round-trips ISO days and rejects junk", () => {
    const d = toDay("2026-03-01") as number;
    expect(fromDay(d)).toBe("2026-03-01");
    expect(fromDay(d - 1)).toBe("2026-02-28");
    expect(toDay("01/03/2026")).toBeNull();
    expect(toDay(null)).toBeNull();
  });

  it("turns one date into a one-day task and orders reversed dates", () => {
    expect(taskRange({ due: "2026-03-05", done: false })).toEqual({
      start: toDay("2026-03-05"),
      end: toDay("2026-03-05"),
    });
    expect(taskRange({ start: "2026-03-09", due: "2026-03-05", done: false })).toEqual({
      start: toDay("2026-03-05"),
      end: toDay("2026-03-09"),
    });
    expect(taskRange({ done: false })).toBeNull();
    expect(taskRange(null)).toBeNull();
  });

  it("lists dated topics in map order with progress", () => {
    const s = sheetFrom({ A: { A1: {} }, B: {} });
    (s.topics.B as Topic).task = {
      start: "2026-03-01",
      due: "2026-03-03",
      progress: 40,
      done: false,
    };
    (s.topics.A1 as Topic).task = { due: "2026-02-20", done: true };
    const tasks = ganttTasks(s);
    expect(tasks.map((t) => t.id)).toEqual(["A1", "B"]);
    expect(tasks[0]).toMatchObject({ progress: 100, done: true, parent: "A", depth: 2 });
    expect(tasks[1]?.progress).toBe(40);
  });

  it("frames every task and today with some room", () => {
    const now = toDay("2026-03-10") as number;
    const w = ganttWindow([{ start: now - 20, end: now + 40 } as never], now);
    expect(w.from).toBe(now - 23);
    expect(w.to).toBe(now + 47);
    const small = ganttWindow([], now);
    expect(small.to - small.from + 1).toBe(28);
  });

  it("moves bars and keeps ends from crossing", () => {
    const r = { start: 10, end: 14 };
    expect(draggedRange(r, "move", 3)).toEqual({ start: 13, end: 17 });
    expect(draggedRange(r, "start", 9)).toEqual({ start: 14, end: 14 });
    expect(draggedRange(r, "end", -9)).toEqual({ start: 10, end: 10 });
  });
});
