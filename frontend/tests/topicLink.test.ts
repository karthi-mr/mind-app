import { afterEach, describe, expect, it, vi } from "vitest";
import { runCommand } from "@/features/editor/commands";
import { flashTopic, topicLink } from "@/features/editor/topicLink";
import { useToastStore } from "@/components/toastStore";
import { useDocStore } from "@/store/documentStore";
import { blankSheet } from "@/store/topicOps";

describe("links to a topic", () => {
  afterEach(() => vi.useRealTimers());

  it("builds the link and copies the selected topic's", async () => {
    expect(topicLink("m1", "s1", "t 1")).toBe(
      `${window.location.origin}/maps/m1?sheet=s1&topic=t%201`,
    );
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const sheet = blankSheet("Plan");
    useDocStore.getState().load({ mapId: "m1", sheetId: "s1", sheet, revision: 1 });
    useDocStore.getState().select([sheet.rootTopicId]);
    runCommand("copyTopicLink");
    await vi.waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(
        `${window.location.origin}/maps/m1?sheet=s1&topic=${encodeURIComponent(sheet.rootTopicId)}`,
      ),
    );
    await vi.waitFor(() =>
      expect(useToastStore.getState().toasts.at(-1)?.message).toBe("Link to “Plan” copied"),
    );
  });

  it("pulses the topic once it's drawn, then stops", () => {
    vi.useFakeTimers();
    flashTopic("t9");
    const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
    g.setAttribute("data-topic-id", "t9");
    document.body.appendChild(g);
    vi.advanceTimersByTime(150);
    expect(g.classList.contains("mf-flash")).toBe(true);
    vi.advanceTimersByTime(2500);
    expect(g.classList.contains("mf-flash")).toBe(false);
    g.remove();
  });
});
