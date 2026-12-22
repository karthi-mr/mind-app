import { describe, expect, it } from "vitest";
import {
  addField,
  deleteField,
  fieldChips,
  fieldTotals,
  formatFieldValue,
  parseNumber,
  setFieldValue,
  updateField,
} from "@/store/fieldOps";
import type { FieldDef } from "@/types/sheet";
import { sheetFrom } from "../fixtures";

function budget() {
  const s = sheetFrom({ Trip: { Hotel: {}, Food: {} }, Other: {} });
  addField(s, { name: "Cost", kind: "number", unit: "₹" }, "f_cost");
  setFieldValue(s, "Hotel", "f_cost", 1200);
  setFieldValue(s, "Food", "f_cost", 300.5);
  setFieldValue(s, "Trip", "f_cost", 100);
  return s;
}
const field = (patch: Partial<FieldDef>): FieldDef => ({
  id: "f_x",
  name: "X",
  kind: "number",
  options: [],
  unit: "",
  total: false,
  show: true,
  ...patch,
});

describe("custom fields", () => {
  it("adds numbers up each branch, leaving out topics with none", () => {
    const totals = fieldTotals(budget(), "f_cost");
    expect(totals.get("Trip")).toBe(1600.5);
    expect(totals.get("t_root")).toBe(1600.5);
    expect(totals.has("Other")).toBe(false);
  });

  it("shows values and totals as tags on the map", () => {
    const s = budget();
    const chips = fieldChips(s);
    expect(chips.get("Hotel")).toEqual(["Cost: ₹1,200"]);
    expect(chips.get("Trip")).toEqual(["Cost total: ₹1,600.5"]);
    updateField(s, "f_cost", { show: false });
    expect(fieldChips(s).size).toBe(0);
  });

  it("deletes a field together with its values", () => {
    const s = budget();
    deleteField(s, "f_cost");
    expect(s.fields).toEqual([]);
    expect(s.topics["Hotel"]!.fields).toEqual({});
  });

  it("clears a value instead of storing a blank", () => {
    const s = budget();
    setFieldValue(s, "Hotel", "f_cost", null);
    expect(s.topics["Hotel"]!.fields).toEqual({});
  });

  it("cleans up choices", () => {
    const s = budget();
    const id = addField(s, { name: "Status", kind: "choice" })!;
    updateField(s, id, { options: [" Open", "Done", "", "Open"] });
    expect(s.fields!.find((f) => f.id === id)!.options).toEqual(["Open", "Done"]);
  });

  it("refuses a nameless field", () => {
    expect(addField(budget(), { name: "  ", kind: "text" })).toBeNull();
  });

  it("reads numbers the way people type them", () => {
    expect(parseNumber("₹1,200.50", "₹")).toBe(1200.5);
    expect(parseNumber("3 h", "h")).toBe(3);
    expect(parseNumber("-4")).toBe(-4);
    expect(parseNumber("lots")).toBeNull();
    expect(parseNumber("1e999")).toBeNull();
  });

  it("puts currency signs before and units after", () => {
    expect(formatFieldValue(field({ unit: "₹" }), 1200)).toBe("₹1,200");
    expect(formatFieldValue(field({ unit: "h" }), 3.5)).toBe("3.5 h");
    expect(formatFieldValue(field({ unit: "%" }), 40)).toBe("40 %");
    expect(formatFieldValue(field({ kind: "checkbox" }), true)).toBe("Yes");
    expect(formatFieldValue(field({}), undefined)).toBe("");
  });
});
