import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STICKERS, stickerSrc } from "@/features/stickers";
import {
  extendFocus,
  formatRemaining,
  startFocus,
  stopFocus,
  tickFocus,
  useFocusStore,
} from "@/features/views/focusSession";
import { FocusTimer } from "@/features/views/FocusTimer";
import { canRecord, startRecording } from "@/features/views/recorder";
import { useViewStore } from "@/features/views/viewStore";
import { useDocStore } from "@/store/documentStore";
import * as ops from "@/store/topicOps";
import { useUiStore } from "@/store/uiStore";
import { openEditor } from "./editorHarness";
import { sheetFrom } from "./fixtures";

const doc = () => useDocStore.getState();

beforeEach(() => {
  useDocStore.getState().reset();
  stopFocus(false);
  useViewStore.getState().reset();
});

describe("focus sessions", () => {
  it("counts ideas added until time runs out, and can be extended", () => {
    act(() =>
      doc().load({ mapId: "m1", sheetId: "s1", sheet: sheetFrom({ A: {} }, "Root"), revision: 1 }),
    );
    startFocus(10, 0);
    expect(useFocusStore.getState().endsAt).toBe(600_000);
    expect(useViewStore.getState().zen).toBe(true);
    act(() => {
      doc().commit("Add", (d) => ops.addChild(d, d.rootTopicId, "t_new1", "Idea 1"));
      doc().commit("Add", (d) => ops.addChild(d, d.rootTopicId, "t_new2", "Idea 2"));
    });
    render(<FocusTimer />);
    expect(screen.getByRole("timer", { name: "Focus session" })).toHaveTextContent("2 ideas");
    tickFocus(599_000);
    expect(useFocusStore.getState().result).toBeNull();
    act(() => tickFocus(600_000));
    expect(useFocusStore.getState().result).toEqual({ ideas: 2, minutes: 10 });
    expect(screen.getByRole("status")).toHaveTextContent("Time's up! You added 2 ideas in 10 min.");
    act(() => extendFocus(5, 600_000));
    expect(useFocusStore.getState()).toMatchObject({ endsAt: 900_000, minutes: 15, result: null });
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(useFocusStore.getState().endsAt).toBeNull();
    expect(useViewStore.getState().zen).toBe(false);
  });

  it("formats the time left", () => {
    expect(formatRemaining(125_000)).toBe("2:05");
    expect(formatRemaining(-5)).toBe("0:00");
    expect(formatRemaining(400)).toBe("0:01");
  });
});

describe("stickers", () => {
  it("puts a sticker on the selected topic", async () => {
    await openEditor();
    act(() => {
      doc().select(["B"]);
      useUiStore.getState().openInspector("topic", "image");
    });
    expect(STICKERS).toHaveLength(24);
    fireEvent.click(await screen.findByRole("button", { name: "Sticker: Rocket" }));
    expect(doc().sheet?.topics.B?.image).toMatchObject({
      src: stickerSrc("rocket"),
      width: 64,
      height: 64,
    });
    // With an image set, the picker sits behind the Stickers button; the current one is marked.
    fireEvent.click(screen.getByRole("button", { name: "Stickers" }));
    expect(screen.getByRole("button", { name: "Sticker: Rocket" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
});

describe("recording", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("isn't offered where the browser can't record", () => {
    expect(canRecord()).toBe(false);
  });

  it("records the shared screen and hands back a video", async () => {
    const stopped = vi.fn();
    const track = {
      kind: "video",
      stop: stopped,
      addEventListener: vi.fn(),
    };
    const display = {
      getVideoTracks: () => [track],
      getAudioTracks: () => [],
      getTracks: () => [track],
    };
    class FakeRecorder {
      static isTypeSupported = (t: string) => t === "video/webm";
      mimeType = "video/webm";
      state = "recording";
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: ((e: Event) => void) | null = null;
      start() {
        this.ondataavailable?.({ data: new Blob(["frame"]) });
      }
      stop() {
        this.state = "inactive";
        this.onstop?.(new Event("stop"));
      }
    }
    vi.stubGlobal("MediaRecorder", FakeRecorder);
    vi.stubGlobal(
      "MediaStream",
      class {
        constructor(public tracks: unknown[]) {}
      },
    );
    vi.stubGlobal("navigator", {
      ...navigator,
      mediaDevices: { getDisplayMedia: vi.fn().mockResolvedValue(display), getUserMedia: vi.fn() },
    });
    expect(canRecord()).toBe(true);
    const rec = await startRecording(false);
    expect(rec.mimeType).toBe("video/webm");
    const blob = await rec.stop();
    expect(blob.size).toBe(5);
    expect(stopped).toHaveBeenCalled();
  });
});
