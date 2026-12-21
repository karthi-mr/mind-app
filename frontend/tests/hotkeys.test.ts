import { describe, expect, it } from "vitest";
import { formatCombo, matches, parseCombo, resolveCommand } from "@/hooks/hotkeys";
import { DEFAULT_KEYMAP } from "@/features/editor/keymap";
import { findNeighbor } from "@/store/navigation";
import { wheelZoomFactor } from "@/canvas/wheel";

const key = (init: KeyboardEventInit) => new KeyboardEvent("keydown", init);

describe("hotkeys", () => {
  it("parses combos", () => {
    expect(parseCombo("Mod+Shift+Z")).toEqual({ mod: true, shift: true, alt: false, key: "Z" });
  });

  it("maps Mod to Cmd on macOS and Ctrl elsewhere", () => {
    const combo = parseCombo("Mod+Z");
    expect(matches(combo, key({ code: "KeyZ", key: "z", metaKey: true }), true)).toBe(true);
    expect(matches(combo, key({ code: "KeyZ", key: "z", ctrlKey: true }), true)).toBe(false);
    expect(matches(combo, key({ code: "KeyZ", key: "z", ctrlKey: true }), false)).toBe(true);
  });

  it("requires exact modifiers", () => {
    expect(matches(parseCombo("Tab"), key({ key: "Tab", shiftKey: true }))).toBe(false);
    expect(matches(parseCombo("Shift+Tab"), key({ key: "Tab", shiftKey: true }))).toBe(true);
  });

  it("resolves commands from the default keymap", () => {
    expect(resolveCommand(DEFAULT_KEYMAP, key({ key: "Enter" }))).toBe("addSibling");
    expect(resolveCommand(DEFAULT_KEYMAP, key({ key: "Tab" }))).toBe("addChild");
    expect(resolveCommand(DEFAULT_KEYMAP, key({ key: "Tab", shiftKey: true }))).toBe("promote");
    expect(resolveCommand(DEFAULT_KEYMAP, key({ key: " ", code: "Space" }))).toBe("toggleCollapse");
    expect(
      resolveCommand(
        DEFAULT_KEYMAP,
        key({ key: "z", code: "KeyZ", ctrlKey: true, shiftKey: true }),
        false,
      ),
    ).toBe("redo");
    expect(resolveCommand(DEFAULT_KEYMAP, key({ key: "q", code: "KeyQ" }))).toBeNull();
  });

  it("formats combos for display", () => {
    expect(formatCombo("Mod+Shift+Z", true)).toBe("⌘⇧Z");
    expect(formatCombo("Mod+Shift+Z", false)).toBe("Ctrl+Shift+Z");
  });
});

describe("spatial navigation", () => {
  const box = (x: number, y: number) => ({ x, y, width: 40, height: 20 });
  const boxes = new Map([
    ["root", box(0, 0)],
    ["right", box(100, 0)],
    ["rightBelow", box(100, 60)],
    ["left", box(-100, 5)],
    ["farAbove", box(0, -300)],
  ]);

  it("moves to the nearest topic in the direction", () => {
    expect(findNeighbor(boxes, "root", "right")).toBe("right");
    expect(findNeighbor(boxes, "root", "left")).toBe("left");
    expect(findNeighbor(boxes, "right", "down")).toBe("rightBelow");
    expect(findNeighbor(boxes, "root", "up")).toBe("farAbove");
  });

  it("does not jump to a far-off sibling that is only slightly in the direction", () => {
    // A wide sibling higher up has its centre a bit to the left; that is "up", not "left".
    const siblings = new Map([
      ["short", { x: 100, y: 200, width: 60, height: 20 }],
      ["wide", { x: 0, y: 50, width: 200, height: 40 }],
    ]);
    expect(findNeighbor(siblings, "short", "left")).toBeNull();
    expect(findNeighbor(siblings, "short", "up")).toBe("wide");
  });

  it("returns null at the edge", () => {
    expect(findNeighbor(boxes, "right", "right")).toBeNull();
  });
});

describe("wheel zoom", () => {
  it("zooms about 15% per mouse-wheel notch", () => {
    expect(wheelZoomFactor({ deltaY: -100, deltaMode: 0 })).toBeCloseTo(1.15, 2);
    expect(wheelZoomFactor({ deltaY: 3, deltaMode: 1 })).toBeCloseTo(1 / 1.15, 2);
  });
  it("zooms proportionally for small trackpad deltas", () => {
    expect(wheelZoomFactor({ deltaY: -10, deltaMode: 0 })).toBeCloseTo(Math.exp(0.1));
  });
});
