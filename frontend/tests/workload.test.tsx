import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TaskItem } from "@/api/tasks";
import { Workload } from "@/features/dashboard/Workload";
import { personLoads, weekOf } from "@/features/dashboard/personLoads";
import { mockFetch, renderWithProviders } from "./utils";

const task = (topic: string, over: Partial<TaskItem> = {}): TaskItem => ({
  map_id: "m1",
  map_title: "Launch",
  sheet_id: "s1",
  sheet_title: "Sheet 1",
  topic_id: topic,
  title: `Task ${topic}`,
  start: null,
  due: null,
  assignee: null,
  progress: 0,
  done: false,
  can_edit: true,
  ...over,
});

const TODAY = "2026-12-30"; // a Wednesday
const WEEKS = [0, 1, 2].map((n) => weekOf(TODAY, n));

describe("personLoads", () => {
  it("starts weeks on Monday, also across a new year", () => {
    expect(WEEKS).toEqual(["2026-12-28", "2027-01-04", "2027-01-11"]);
    expect(weekOf("2027-01-03")).toBe("2026-12-28");
    expect(weekOf("2026-12-28", -1)).toBe("2026-12-21");
  });

  it("counts a task in every week it runs through", () => {
    const [asha] = personLoads(
      [
        task("long", { assignee: "Asha", start: "2026-12-29", due: "2027-01-11" }),
        task("short", { assignee: "asha ", due: "2027-01-10" }),
      ],
      [],
      WEEKS,
      TODAY,
    );
    expect(asha!.weeks.map((w) => w.map((t) => t.topic_id))).toEqual([
      ["long"],
      ["long", "short"],
      ["long"],
    ]);
    expect(asha!.total).toBe(2);
  });

  it("keeps overdue, undated and finished tasks out of the weeks", () => {
    const rows = personLoads(
      [
        task("late", { assignee: "Asha", start: "2026-12-01", due: "2026-12-29" }),
        task("someday", { assignee: "Asha" }),
        task("done", { assignee: "Asha", due: TODAY, done: true }),
        task("today", { due: TODAY }),
      ],
      ["Ravi"],
      WEEKS,
      TODAY,
    );
    // Team members without tasks are listed; the tasks nobody has come last.
    expect(rows.map((r) => r.name)).toEqual(["Asha", "Ravi", "Nobody yet"]);
    expect(rows[0]!.overdue).toHaveLength(1);
    expect(rows[0]!.undated).toHaveLength(1);
    expect(rows[0]!.weeks.flat()).toEqual([]);
    expect(rows[1]!.total).toBe(0);
    expect(rows[2]!.weeks[0]).toHaveLength(1);
  });
});

describe("Workload page", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 30, 12));
  });
  afterEach(() => vi.useRealTimers());

  it("marks who has too much, and hands a task to a teammate", async () => {
    let list = ["a", "b", "c"].map((id) => task(id, { assignee: "Asha", due: "2026-12-31" }));
    const patches: unknown[] = [];
    const asked: string[] = [];
    mockFetch((url, init) => {
      if (init?.method === "PATCH") {
        const body = JSON.parse(String(init.body)) as { assignee: string };
        patches.push([url, body]);
        list = list.map((t) => (url.endsWith(`/${t.topic_id}`) ? { ...t, ...body } : t));
        return { status: 200, body: { revision: 2 } };
      }
      if (url.includes("/members"))
        return {
          status: 200,
          body: ["Asha", "Ravi"].map((n) => ({
            user_id: n,
            display_name: n,
            email: `${n}@example.com`,
            role: "member",
          })),
        };
      if (url.includes("/teams"))
        return { status: 200, body: [{ id: "t1", name: "Crew", role: "owner", member_count: 2 }] };
      asked.push(url);
      return { status: 200, body: list };
    });
    renderWithProviders(<Workload />, "/maps?workload=1&scope=t1");

    expect(await screen.findByText("Free")).toBeInTheDocument(); // Ravi
    expect(asked.at(-1)).toContain("team_id=t1");
    // Three tasks are fine for a week of five, but too much for a week of two.
    screen.getByRole("button", { name: "Asha, This week: 3 tasks" });
    fireEvent.change(screen.getByLabelText("Tasks in a full week"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Asha, This week: 3 tasks, too much" }));

    const chosen = within(screen.getByRole("region", { name: "Chosen tasks" }));
    fireEvent.change(chosen.getByLabelText("Assigned to: Task b"), { target: { value: "Ravi" } });
    await screen.findByRole("button", { name: "Ravi, This week: 1 task" });
    screen.getByRole("button", { name: "Asha, This week: 2 tasks, full" });
    await waitFor(() => expect(patches).toEqual([["/api/tasks/s1/b", { assignee: "Ravi" }]]));
  });
});
