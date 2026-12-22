import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { useToastStore } from "@/components/toastStore";
import { ChangeHistory } from "@/features/editor/ChangeHistory";
import { mockFetch, renderWithProviders } from "./utils";

const change = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  sheet_id: "s1",
  sheet_title: "Sheet 1",
  user_id: "u2",
  user_name: "Sam Lee",
  created_at: "2026-12-20T10:00:00Z",
  updated_at: "2026-12-20T10:04:00Z",
  items: ["Added “Budget”", "Renamed “Plan” to “Plan B”"],
  added: 1,
  removed: 0,
  edited: 1,
  is_undo: false,
  undone_at: null,
  undone_by: null,
  can_undo: true,
  ...over,
});

describe("change history", () => {
  it("lists who changed what, and undoes one change", async () => {
    let undone = false;
    const spy = mockFetch((url, init) => {
      if (url.endsWith("/changes/c1/undo") && init?.method === "POST") {
        undone = true;
        return { status: 200, body: { revision: 7, skipped: 0 } };
      }
      if (url.includes("/maps/m1/changes")) {
        return {
          status: 200,
          body: [
            change(
              "c1",
              undone ? { undone_at: "2026-12-20T11:00:00Z", undone_by: "Me", can_undo: false } : {},
            ),
            change("c0", {
              user_name: "Me",
              items: ["Changed the theme"],
              can_undo: false,
              undone_at: "2026-12-20T09:00:00Z",
              undone_by: "Me",
            }),
          ],
        };
      }
      return { status: 404 };
    });
    const saveNow = vi.fn(async () => true);
    const onUndone = vi.fn();
    renderWithProviders(
      <ChangeHistory
        mapId="m1"
        open
        onOpenChange={() => {}}
        saveNow={saveNow}
        onUndone={onUndone}
      />,
    );
    const entry = await screen.findByText("Added “Budget”");
    const row = entry.closest("[data-change-id]") as HTMLElement;
    expect(within(row).getByText("Sam Lee")).toBeInTheDocument();
    expect(within(row).getByText("Renamed “Plan” to “Plan B”")).toBeInTheDocument();
    expect(screen.getByText("Undone by Me")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Undo / })).toHaveLength(1);

    const user = userEvent.setup();
    await user.click(within(row).getByRole("button", { name: /^Undo Sam Lee's change/ }));
    await user.click(await screen.findByRole("button", { name: "Undo change" }));
    await waitFor(() => expect(onUndone).toHaveBeenCalledWith("s1", 7));
    expect(saveNow).toHaveBeenCalled();
    expect(spy.mock.calls.some(([u]) => String(u).endsWith("/changes/c1/undo"))).toBe(true);
    await waitFor(() =>
      expect(useToastStore.getState().toasts.map((t) => t.message)).toContain(
        "Undid Sam Lee's change",
      ),
    );
  });
});
