import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { NewMapDialog } from "@/features/dashboard/NewMapDialog";
import { blankSheet } from "@/store/topicOps";
import { mockFetch, renderWithProviders } from "./utils";

const tpl = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  id,
  name,
  category: "Meetings",
  description: "",
  is_builtin: false,
  is_skeleton: false,
  preview: blankSheet(name),
  team_id: null,
  team_name: null,
  can_delete: true,
  ...over,
});

describe("team templates", () => {
  it("groups them under their team; only deletable ones offer Delete", async () => {
    mockFetch((url) => {
      if (url.endsWith("/templates"))
        return {
          status: 200,
          body: [
            tpl("a", "My plan"),
            tpl("b", "Retro", { team_id: "t1", team_name: "Design", can_delete: false }),
          ],
        };
      return { status: 200, body: [] };
    });
    renderWithProviders(<NewMapDialog open onOpenChange={() => {}} folderId={null} />);
    const team = await screen.findByRole("heading", { name: "Team: Design" });
    const section = team.closest("section") ?? team.parentElement!;
    expect(within(section).getByRole("button", { name: "Use Retro" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete template Retro" })).toBeNull();
    expect(screen.getByRole("button", { name: "Delete template My plan" })).toBeInTheDocument();
  });
});
