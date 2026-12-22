import { describe, expect, it } from "vitest";
import { columnSum, tableRows } from "@/features/views/table";
import { addField, setFieldValue } from "@/store/fieldOps";
import { sheetFrom } from "../fixtures";

function sheet() {
  const s = sheetFrom({ Trip: { Hotel: {}, Food: {} }, Books: {} });
  addField(s, { name: "Cost", kind: "number" }, "f_cost");
  setFieldValue(s, "Hotel", "f_cost", 900);
  setFieldValue(s, "Food", "f_cost", 1000);
  s.topics["Food"]!.task = { done: false, due: "2026-03-01", assignee: "Priya" };
  s.topics["Hotel"]!.task = { done: true, due: "2026-02-01" };
  return s;
}
const titles = (rows: ReturnType<typeof tableRows>) => rows.map((r) => r.topic.title);

describe("table rows", () => {
  it("lists every topic in map order with its depth", () => {
    const rows = tableRows(sheet(), "", null);
    expect(titles(rows)).toEqual(["Root", "Trip", "Hotel", "Food", "Books"]);
    expect(rows.map((r) => r.depth)).toEqual([0, 1, 2, 2, 1]);
  });

  it("filters by every word, across columns", () => {
    expect(titles(tableRows(sheet(), "priya food", null))).toEqual(["Food"]);
    expect(titles(tableRows(sheet(), "1,000", null))).toEqual(["Food"]);
    expect(titles(tableRows(sheet(), "", null, true))).toEqual(["Hotel", "Food"]);
  });

  it("sorts numbers as numbers, with blanks last either way", () => {
    const s = sheet();
    s.fields![0]!.total = false;
    const up = titles(tableRows(s, "", { key: "f_cost", descending: false }));
    const down = titles(tableRows(s, "", { key: "f_cost", descending: true }));
    expect(up.slice(0, 2)).toEqual(["Hotel", "Food"]);
    expect(down.slice(0, 2)).toEqual(["Food", "Hotel"]);
    expect(titles(tableRows(s, "", { key: "due", descending: true })).slice(0, 2)).toEqual([
      "Food",
      "Hotel",
    ]);
  });

  it("sums each topic's own value once", () => {
    expect(columnSum(tableRows(sheet(), "", null), "f_cost")).toBe(1900);
    expect(columnSum([], "f_cost")).toBeNull();
  });
});
