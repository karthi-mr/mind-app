import { afterEach, describe, expect, it } from "vitest";
import { trackFocusModality } from "@/lib/focusModality";

let stop: (() => void) | null = null;
afterEach(() => stop?.());

describe("focus modality", () => {
  it("turns focus rings on with Tab and off with a pointer press", () => {
    stop = trackFocusModality();
    const root = document.documentElement;
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
    expect(root.hasAttribute("data-keyboard-nav")).toBe(false);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab" }));
    expect(root.hasAttribute("data-keyboard-nav")).toBe(true);
    document.dispatchEvent(new Event("pointerdown"));
    expect(root.hasAttribute("data-keyboard-nav")).toBe(false);
  });
});
