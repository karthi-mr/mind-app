/** Phase 9: AI assist on the frontend: outline streaming, SSE parsing and one-step undo. */
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AiStreamError, streamAi } from "@/api/ai";
import {
  aiExpand,
  aiGenerate,
  aiSummarise,
  textToNoteHtml,
  useAiStore,
} from "@/features/ai/aiActions";
import { OutlineStream, outlineLine } from "@/features/ai/outlineStream";
import { useDocStore } from "@/store/documentStore";
import { getTopic } from "@/store/topicOps";
import { openEditor } from "./editorHarness";
import { sheetFrom } from "./fixtures";
import { mockFetch } from "./utils";

afterEach(() => {
  vi.unstubAllGlobals();
  useAiStore.setState({ running: null, controller: null });
});

/** A text/event-stream response, delivered in the given pieces. */
function sse(pieces: string[]): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const p of pieces) controller.enqueue(encoder.encode(p));
      controller.close();
    },
  });
  return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

const ev = (payload: object) => `data: ${JSON.stringify(payload)}\n\n`;
const textEvents = (...texts: string[]) => texts.map((t) => ev({ type: "text", text: t }));

/** Route /api/ai/* to `ai`, everything else to the fetch the editor harness installed. */
function stubAi(ai: (url: string, body: unknown) => Response) {
  const base = globalThis.fetch;
  const calls: { url: string; body: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("/api/ai/") && url !== "/api/ai/status") {
        const body: unknown = JSON.parse(String(init?.body));
        calls.push({ url, body });
        return ai(url, body);
      }
      return base(input, init);
    }),
  );
  return calls;
}

const childTitles = (id: string) => {
  const s = useDocStore.getState().sheet;
  if (!s) throw new Error("no sheet");
  return getTopic(s, id).children.map((c) => getTopic(s, c).title);
};

describe("outline parsing", () => {
  it("cleans lines and skips chatter", () => {
    expect(outlineLine("  - **Food**:")).toEqual({ indent: 2, title: "Food" });
    expect(outlineLine("\t1. `Ramen`")).toEqual({ indent: 4, title: "Ramen" });
    expect(outlineLine("- [x] Book hotel")).toEqual({ indent: 0, title: "Book hotel" });
    expect(outlineLine("   ")).toBeNull();
    expect(outlineLine("---")).toBeNull();
  });

  it("builds nested topics from lines split across chunks, any indent width", () => {
    const added: [string, string][] = [];
    let n = 0;
    const out = new OutlineStream("root", (parent, title) => {
      const id = `n${++n}`;
      added.push([parent, title]);
      return id;
    });
    for (const chunk of ["- Fo", "od\n    - Ra", "men\n    - Sushi\n- Pla", "ces\n\t- Kyoto"])
      out.push(chunk);
    expect(added).toEqual([
      ["root", "Food"],
      ["n1", "Ramen"],
      ["n1", "Sushi"],
      ["root", "Places"],
    ]);
    // The last line has no newline: it waits for the end of the reply.
    out.finish();
    expect(added.slice(4)).toEqual([["n4", "Kyoto"]]);
  });

  it("stops at the topic limit", () => {
    const out = new OutlineStream("root", () => "x", 2);
    expect(out.push("- a\n- b\n- c\n")).toBe(false);
    expect(out.count).toBe(2);
  });

  it("escapes note text", () => {
    expect(textToNoteHtml("One <b>\nline\n\nTwo & three")).toBe(
      "<p>One &lt;b&gt;<br>line</p><p>Two &amp; three</p>",
    );
  });
});

describe("streamAi", () => {
  it("reads events split anywhere and finishes on done", async () => {
    const raw = [...textEvents("- A\n", "- B"), ev({ type: "done" })].join("");
    const pieces = [raw.slice(0, 7), raw.slice(7, 30), raw.slice(30)];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => sse(pieces)),
    );
    const seen: string[] = [];
    await streamAi("generate", { prompt: "x" }, (t) => seen.push(t));
    expect(seen.join("")).toBe("- A\n- B");
  });

  it("rejects with the server's message on an error event or a cut-off reply", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => sse([...textEvents("- A"), ev({ type: "error", message: "Declined" })])),
    );
    await expect(streamAi("generate", {}, () => {})).rejects.toEqual(new AiStreamError("Declined"));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => sse(textEvents("- A"))),
    );
    await expect(streamAi("generate", {}, () => {})).rejects.toThrow("cut off");
  });

  it("turns a refused request into an ApiError", async () => {
    mockFetch(() => ({
      status: 429,
      body: { error: { code: "rate_limited", message: "Too many AI requests." } },
    }));
    await expect(streamAi("generate", {}, () => {})).rejects.toMatchObject({
      status: 429,
      message: "Too many AI requests.",
    });
  });
});

describe("AI in the editor", () => {
  const aiOn = (url: string) =>
    url.endsWith("/ai/status")
      ? { status: 200, body: { enabled: true, provider: "fake", model: "m" } }
      : null;

  it("hides the AI menu when AI is off", async () => {
    await openEditor(undefined, (url) =>
      url.endsWith("/ai/status")
        ? { status: 200, body: { enabled: false, provider: null, model: null } }
        : null,
    );
    await act(async () => new Promise((r) => setTimeout(r, 0)));
    expect(screen.queryByRole("button", { name: "AI assist" })).not.toBeInTheDocument();
  });

  it("generates a map from the menu, streaming topics in, and one undo removes it", async () => {
    const user = userEvent.setup();
    await openEditor(sheetFrom({ Existing: {} }, "Trip"), aiOn);
    const calls = stubAi(() =>
      sse([...textEvents("- Food\n  - Ra", "men\n- Places\n  - Kyoto"), ev({ type: "done" })]),
    );
    await user.click(await screen.findByRole("button", { name: "AI assist" }));
    await user.click(await screen.findByRole("menuitem", { name: /Generate map/ }));
    const dialog = await screen.findByRole("dialog", { name: "Generate a map" });
    await user.type(within(dialog).getByLabelText("Prompt"), "Japan trip");
    await user.click(within(dialog).getByRole("button", { name: "Generate" }));

    const root = useDocStore.getState().sheet?.rootTopicId ?? "";
    await waitFor(() => expect(childTitles(root)).toEqual(["Existing", "Food", "Places"]));
    expect(calls[0]).toEqual({ url: "/api/ai/generate", body: { prompt: "Japan trip" } });
    const sheet = useDocStore.getState().sheet;
    const food = sheet && getTopic(sheet, root).children[1];
    expect(food && childTitles(food)).toEqual(["Ramen"]);
    expect(await screen.findByText("Kyoto")).toBeInTheDocument();
    await waitFor(() => expect(useAiStore.getState().running).toBeNull());

    act(() => useDocStore.getState().undo());
    expect(childTitles(root)).toEqual(["Existing"]);
    act(() => useDocStore.getState().redo());
    expect(childTitles(root)).toEqual(["Existing", "Food", "Places"]);
  });

  it("renames a default central topic after the prompt", async () => {
    await openEditor(sheetFrom({}, "Central Topic"), aiOn);
    stubAi(() => sse([...textEvents("- One"), ev({ type: "done" })]));
    await act(() => aiGenerate("Garden plan"));
    const s = useDocStore.getState().sheet;
    expect(s && getTopic(s, s.rootTopicId).title).toBe("Garden plan");
    act(() => useDocStore.getState().undo());
    const after = useDocStore.getState().sheet;
    expect(after && getTopic(after, after.rootTopicId).title).toBe("Central Topic");
  });

  it("expands the selected topic with its path and existing ideas", async () => {
    await openEditor(sheetFrom({ Food: { Ramen: {} } }, "Trip"), aiOn);
    const calls = stubAi(() =>
      sse([...textEvents("- Sushi\n- Tempura\n- Udon\n- Extra"), ev({ type: "done" })]),
    );
    const s = useDocStore.getState().sheet;
    const food = s ? (getTopic(s, s.rootTopicId).children[0] ?? "") : "";
    await act(() => aiExpand(food, 3));
    expect(calls[0]?.body).toEqual({ path: ["Trip", "Food"], existing: ["Ramen"], count: 3 });
    // Never more than asked for.
    expect(childTitles(food)).toEqual(["Ramen", "Sushi", "Tempura", "Udon"]);
  });

  it("summarises a branch into the topic's note, kept with the note it had", async () => {
    await openEditor(sheetFrom({ Food: { Ramen: {}, Sushi: {} } }, "Trip"), aiOn);
    const calls = stubAi(() =>
      sse([...textEvents("Food is ", "central.\n\nTry both."), ev({ type: "done" })]),
    );
    const s = useDocStore.getState().sheet;
    const food = s ? (getTopic(s, s.rootTopicId).children[0] ?? "") : "";
    act(() =>
      useDocStore.getState().commit("note", (d) => {
        const t = d.topics[food];
        if (t) t.notes = { html: "<p>Mine</p>", text: "Mine" };
      }),
    );
    await act(() => aiSummarise(food));
    expect(calls[0]?.body).toEqual({ path: ["Trip", "Food"], outline: "Food\n\tRamen\n\tSushi" });
    const notes = useDocStore.getState().sheet?.topics[food]?.notes;
    expect(notes).toEqual({
      html: "<p>Mine</p><p>Food is central.</p><p>Try both.</p>",
      text: "Mine\n\nFood is central.\n\nTry both.",
    });
    act(() => useDocStore.getState().undo());
    expect(useDocStore.getState().sheet?.topics[food]?.notes?.text).toBe("Mine");
  });

  it("keeps what arrived when the reply fails, and says why", async () => {
    await openEditor(sheetFrom({}, "Trip"), aiOn);
    stubAi(() =>
      sse([
        ...textEvents("- Kept\n"),
        ev({ type: "error", message: "The AI declined this request." }),
      ]),
    );
    const { useToastStore } = await import("@/components/toastStore");
    await act(() => aiGenerate("x"));
    const s = useDocStore.getState().sheet;
    expect(s && childTitles(s.rootTopicId)).toEqual(["Kept"]);
    expect(useToastStore.getState().toasts.map((t) => t.message)).toContain(
      "The AI declined this request.",
    );
  });
});
