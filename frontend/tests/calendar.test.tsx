import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CalendarFeed } from "@/components/CalendarFeed";
import { monthDays } from "@/features/dashboard/calendarDays";
import { TaskCalendar } from "@/features/dashboard/TaskCalendar";
import { mockFetch, renderWithProviders } from "./utils";

const task = (topic: string, due: string | null, over: Record<string, unknown> = {}) => ({
  map_id: "m1",
  map_title: "Launch",
  sheet_id: "s1",
  sheet_title: "Sheet 1",
  topic_id: topic,
  title: `Task ${topic}`,
  start: null,
  due,
  assignee: null,
  progress: 0,
  done: false,
  can_edit: true,
  ...over,
});

describe("month grid", () => {
  it("covers whole weeks from Monday", () => {
    const days = monthDays(2026, 11); // December 2026 starts on a Tuesday
    expect(days[0]).toBe("2026-11-30");
    expect(days.at(-1)).toBe("2027-01-03");
    expect(days.length % 7).toBe(0);
    expect(days).toContain("2026-12-31");
  });
});

describe("task calendar", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 22, 12));
  });
  afterEach(() => vi.useRealTimers());

  it("puts tasks on their due day and moves them with Alt+arrow keys", async () => {
    const patches: unknown[] = [];
    mockFetch((url, init) => {
      if (url.includes("/api/tasks/s1/") && init?.method === "PATCH") {
        patches.push(JSON.parse(String(init.body)));
        return { status: 200, body: { revision: 3 } };
      }
      if (url.includes("/api/tasks"))
        return {
          status: 200,
          body: [
            task("a", "2026-12-24"),
            task("b", "2026-12-10"),
            task("c", null),
            task("d", "2026-12-24", { done: true }),
          ],
        };
      return { status: 404 };
    });
    renderWithProviders(<TaskCalendar />);
    expect(await screen.findByText("December 2026")).toBeInTheDocument();
    const day = await screen.findByRole("listitem", {
      name: /December 24, 2 tasks|24 December, 2 tasks/,
    });
    expect(within(day).getByRole("button", { name: "Task a, Launch" })).toBeInTheDocument();
    expect(within(day).getByRole("button", { name: "Task d, Launch, done" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Task b, Launch, overdue" })).toBeInTheDocument();
    expect(screen.getByText("1 open task has no due date.")).toBeInTheDocument();

    fireEvent.keyDown(within(day).getByRole("button", { name: "Task a, Launch" }), {
      key: "ArrowRight",
      altKey: true,
    });
    await waitFor(() => expect(patches).toEqual([{ due: "2026-12-25" }]));

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Next month" }));
    expect(screen.getByText("January 2027")).toBeInTheDocument();
  });
});

describe("calendar subscription", () => {
  it("turns the link on, then off", async () => {
    let token: string | null = null;
    mockFetch((url, init) => {
      if (url.endsWith("/calendar/feed")) {
        if (init?.method === "POST") token = "secret-token-1234567890abcdef";
        if (init?.method === "DELETE") {
          token = null;
          return { status: 204 };
        }
        return { status: 200, body: { token } };
      }
      return { status: 404 };
    });
    renderWithProviders(<CalendarFeed />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Get a calendar link" }));
    const link = await screen.findByRole("textbox", { name: "Calendar link" });
    expect((link as HTMLInputElement).value).toMatch(
      /\/api\/calendar\/secret-token-1234567890abcdef\.ics$/,
    );
    await user.click(screen.getByRole("button", { name: "Turn off" }));
    await user.click(await screen.findByRole("button", { name: "Turn off" }));
    expect(await screen.findByRole("button", { name: "Get a calendar link" })).toBeInTheDocument();
  });
});
