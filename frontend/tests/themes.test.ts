import { describe, expect, it } from "vitest";
import { contrast, mix, readableText } from "@/themes/color";
import {
  activeTheme,
  branchColors,
  canvasLook,
  layoutOptionsFor,
  measuredTopic,
  resolveStyle,
} from "@/themes/resolve";
import { THEMES, THEME_FAMILIES, themeById } from "@/themes/themes";
import type { Topic } from "@/types/sheet";
import { sheetFrom } from "./fixtures";

describe("built-in themes", () => {
  it("has at least 10 themes, each family in light and dark", () => {
    expect(THEMES.length).toBeGreaterThanOrEqual(10);
    expect(new Set(THEMES.map((t) => t.id)).size).toBe(THEMES.length);
    for (const t of THEMES) {
      const pair = themeById(t.pairId);
      expect(pair.family).toBe(t.family);
      expect(pair.mode).not.toBe(t.mode);
    }
    expect(THEME_FAMILIES.length * 2).toBe(THEMES.length);
  });

  it.each(THEMES.map((t) => [t.id, t] as const))("%s keeps text readable", (_, t) => {
    for (const level of t.levels) {
      expect(contrast(level.fill, level.text)).toBeGreaterThanOrEqual(3);
    }
    // Plain topics with no fill drawn still need readable text on the background.
    expect(contrast(t.background, t.levels[2].text)).toBeGreaterThanOrEqual(4.5);
    expect(t.palette.length).toBeGreaterThanOrEqual(5);
  });

  it.each(THEMES.filter((t) => t.mode === "dark").map((t) => [t.id, t] as const))(
    "%s keeps the central topic visible on its background",
    (_, t) => {
      // An outlined centre stands out by its border; a filled one by its fill.
      const centre = t.levels[0];
      const shown = centre.borderWidth >= 2 ? centre.border : centre.fill;
      expect(contrast(shown, t.background)).toBeGreaterThanOrEqual(1.5);
    },
  );

  it.each(THEMES.filter((t) => t.levels[0].borderWidth >= 2).map((t) => [t.id, t] as const))(
    "%s draws its outlined centre in a colour that shows on the background",
    (_, t) => {
      expect(contrast(t.levels[0].border, t.background)).toBeGreaterThanOrEqual(2);
    },
  );

  it("offers 300 families with unique names, 20 in each new collection", () => {
    expect(THEME_FAMILIES).toHaveLength(300);
    expect(new Set(THEME_FAMILIES.map((f) => f.name.toLowerCase())).size).toBe(300);
    const collections = ["pastel", "bold", "outline", "minimal", "duotone"];
    collections.push("nature", "retro", "vivid", "contrast", "geometric");
    for (const c of collections) {
      expect(THEME_FAMILIES.filter((f) => f.category === c)).toHaveLength(20);
    }
    for (const t of THEMES) expect(t.id).toMatch(/^[a-z0-9-]+$/);
  });

  it.each(
    THEMES.filter(
      (t) => THEME_FAMILIES.find((f) => f.family === t.family)?.category === "contrast",
    ).map((t) => [t.id, t] as const),
  )("%s meets the stronger Contrast promises", (_, t) => {
    // Pure black or white canvas, near-maximum text contrast, AA text on every fill,
    // and thick borders on main topics and subtopics.
    expect(["#ffffff", "#000000"]).toContain(t.background);
    expect(contrast(t.background, t.levels[2].text)).toBeGreaterThanOrEqual(15);
    for (const level of t.levels)
      expect(contrast(level.fill, level.text)).toBeGreaterThanOrEqual(4.5);
    expect(t.levels[1].borderWidth).toBeGreaterThanOrEqual(2.5);
    expect(t.levels[2].borderWidth).toBeGreaterThanOrEqual(2);
    expect(contrast(t.levels[2].border, t.levels[2].fill)).toBeGreaterThanOrEqual(3);
  });

  it("gives the new collections their own looks", () => {
    const of = (category: string) =>
      THEMES.filter(
        (t) => THEME_FAMILIES.find((f) => f.family === t.family)?.category === category,
      );
    expect(of("geometric").some((t) => t.levels[0].shape === "diamond")).toBe(true);
    expect(of("retro").some((t) => t.pattern === "lines")).toBe(true);
    expect(of("vivid").every((t) => t.rainbow && t.levels[1].borderWidth >= 2.5)).toBe(true);
  });

  it("falls back to the default theme for unknown ids", () => {
    expect(themeById("nope").id).toBe("aurora-light");
  });
});

describe("colour helpers", () => {
  it("mixes and picks readable text", () => {
    expect(mix("#000000", "#ffffff", 0.5)).toBe("#808080");
    expect(readableText("#ffffff")).toBe("#111827");
    expect(readableText("#1e293b")).toBe("#ffffff");
  });
});

describe("style resolution", () => {
  const sheet = () => sheetFrom({ A: { A1: {} }, B: {}, C: {} });

  it("follows the app's mode unless the map pins one", () => {
    const s = sheet();
    s.theme = { id: "tide-light", overrides: {} };
    expect(activeTheme(s, "dark").id).toBe("tide-dark");
    s.theme.overrides.mode = "light";
    expect(activeTheme(s, "dark").id).toBe("tide-light");
  });

  it("topic style beats rainbow colour beats theme level", () => {
    const s = sheet();
    s.theme = { id: "aurora-light", overrides: { rainbow: true } };
    const look = canvasLook(s, "light");
    const colors = branchColors(s, look.theme.palette);
    expect(colors.get("A")).toBe(look.theme.palette[0]);
    expect(colors.get("A1")).toBe(look.theme.palette[0]);
    expect(colors.get("B")).toBe(look.theme.palette[1]);
    const a = s.topics.A as Topic;
    expect(resolveStyle(look, a, 1, colors.get("A")).borderColor).toBe(look.theme.palette[0]);
    a.style = { borderColor: "#123456", fill: "#000000" };
    const own = resolveStyle(look, a, 1, colors.get("A"));
    expect(own.borderColor).toBe("#123456");
    expect(own.color).toBe("#ffffff"); // readable on the custom fill
    const root = resolveStyle(look, s.topics.t_root as Topic, 0);
    expect(root.fill).toBe(look.theme.levels[0].fill);
  });

  it("solid and outline themes keep their look under rainbow branches", () => {
    const s = sheet();
    s.theme = { id: "crimson-light", overrides: { rainbow: true } };
    let look = canvasLook(s, "light");
    let colors = branchColors(s, look.theme.palette);
    const solid = resolveStyle(look, s.topics.B as Topic, 1, colors.get("B"));
    expect(solid.fill).toBe(look.theme.palette[1]);
    expect(contrast(solid.fill, solid.color)).toBeGreaterThanOrEqual(3);
    s.theme = { id: "contour-light", overrides: { rainbow: true } };
    look = canvasLook(s, "light");
    colors = branchColors(s, look.theme.palette);
    const outline = resolveStyle(look, s.topics.B as Topic, 1, colors.get("B"));
    expect(outline.fill).toBe(look.theme.levels[1].fill);
    expect(outline.borderColor).toBe(look.theme.palette[1]);
    expect(resolveStyle(look, s.topics.t_root as Topic, 0).borderWidth).toBe(3);
  });

  it("a main topic's own line colour paints its whole branch", () => {
    const s = sheet();
    (s.topics.A as Topic).style = { lineColor: "#00aa00" };
    expect(branchColors(s, ["#111111"]).get("A1")).toBe("#00aa00");
  });

  it("gives the measurer the theme's shape and font", () => {
    const paper = themeById("paper-light");
    const t = measuredTopic(paper, sheet().topics.A as Topic, 1);
    expect(t.style.shape).toBe("underline");
    expect(t.style.fontFamily).toContain("Georgia");
  });

  it("turns spacing overrides into layout options", () => {
    const normal = layoutOptionsFor({});
    const compact = layoutOptionsFor({ compact: true });
    expect(compact.siblingGap).toBeLessThan(normal.siblingGap);
    expect(layoutOptionsFor({ levelGap: 72 }).levelGap).toBe(72);
  });
});
