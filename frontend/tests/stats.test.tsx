import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { computeStats, wordsOf } from "@/features/stats/stats";
import { StatsDialog } from "@/features/stats/StatsDialog";
import { useViewStore } from "@/features/views/viewStore";
import { useDocStore } from "@/store/documentStore";
import { addChild, blankSheet } from "@/store/topicOps";
import { setTask } from "@/store/contentOps";
import { renderWithProviders } from "./utils";

function sample() {
  const sheet = blankSheet("Garden plan");
  const [a, b] = ["t_a", "t_b"];
  addChild(sheet, sheet.rootTopicId, a, "Water the garden");
  addChild(sheet, a, b, "Garden tools");
  addChild(sheet, b, "t_c", "Buy a hose");
  setTask(sheet, b, { done: true });
  sheet.topics[a]!.labels = ["weekly"];
  return sheet;
}

describe("statistics", () => {
  it("counts topics, depth, tasks, labels and words", () => {
    const s = computeStats([sample()]);
    expect(s).toMatchObject({ topics: 4, depth: 3, tasks: 1, tasksDone: 1 });
    expect(s.words_top[0]).toEqual(["garden", 3]);
    expect(s.labels).toEqual([["weekly", 1]]);
    expect(wordsOf("The plan's 2 ideas, a to-do!")).toEqual(["plan's", "ideas", "to-do"]);
  });

  it("finds a word from the cloud", async () => {
    useDocStore.getState().load({ mapId: "m1", sheetId: "s1", sheet: sample(), revision: 1 });
    renderWithProviders(<StatsDialog open onOpenChange={() => {}} />);
    expect(screen.getByText("levels deep")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "garden, used 3 times" }));
    expect(useViewStore.getState().find).toMatchObject({ open: true, query: "garden" });
  });
});
