import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "@/app/routes";
import { csvCell, sheetToCsv, walkSheet } from "@/io/csv";
import { safeFileName } from "@/io/download";
import { tilePages } from "@/io/pdf";
import { fitScale, MAX_PIXELS, MAX_SIDE } from "@/io/raster";
import { renderSheetSvg } from "@/io/renderSvg";
import { useToastStore } from "@/components/toastStore";
import { detachTopic } from "@/store/topicOps";
import { openEditor } from "./editorHarness";
import { sheetFrom } from "./fixtures";
import { mockFetch, renderWithProviders, sampleUser } from "./utils";

function readBlob(blob: Blob): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(blob);
  });
}

/** Files "saved" through the download link, by name. */
let downloads: { name: string; blob: Blob }[] = [];

beforeEach(() => {
  downloads = [];
  const blobs = new Map<string, Blob>();
  let n = 0;
  vi.stubGlobal(
    "URL",
    Object.assign(URL, {
      createObjectURL: (blob: Blob) => {
        const url = `blob:test/${n++}`;
        blobs.set(url, blob);
        return url;
      },
      revokeObjectURL: () => {},
    }),
  );
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    const blob = blobs.get(this.href);
    if (blob) downloads.push({ name: this.download, blob });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("CSV", () => {
  it("escapes quotes, commas, new lines and formula-like cells", () => {
    expect(csvCell("plain")).toBe("plain");
    expect(csvCell('say "hi", ok')).toBe('"say ""hi"", ok"');
    expect(csvCell("two\nlines")).toBe('"two\nlines"');
    expect(csvCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(csvCell("+1")).toBe("'+1");
    expect(csvCell("@cmd")).toBe("'@cmd");
  });

  it("puts each topic in the column for its level, with task and note columns", () => {
    const sheet = sheetFrom({ Plan: { Design: {}, Build: {} }, Test: {} }, "Project");
    sheet.topics["Design"]!.task = { done: true, start: "2026-01-05", due: "2026-01-09" };
    sheet.topics["Build"]!.notes = { html: "<p>Big job</p>", text: "Big job" };
    sheet.topics["Test"]!.labels = ["qa", "later"];
    const lines = sheetToCsv(sheet)
      .replace(/^\ufeff/, "")
      .trim()
      .split("\r\n");
    expect(lines[0]).toBe(
      "Level 1,Level 2,Level 3,Notes,Labels,Markers,Start,Due,Progress,Done,Waiting for",
    );
    expect(lines.slice(1)).toEqual([
      "Project,,,,,,,,,,",
      ",Plan,,,,,,,,,",
      ",,Design,,,,2026-01-05,2026-01-09,,yes,",
      ",,Build,Big job,,,,,,,",
      ",Test,,,qa; later,,,,,,",
    ]);
  });

  it("walks floating topics after the tree", () => {
    const sheet = sheetFrom({ A: {}, Loose: {} }, "Root");
    detachTopic(sheet, "Loose", { x: 10, y: 10 });
    expect(walkSheet(sheet).map((r) => [r.depth, r.topic.title])).toEqual([
      [0, "Root"],
      [1, "A"],
      [1, "Loose"],
    ]);
  });
});

describe("export helpers", () => {
  it("makes safe file names", () => {
    expect(safeFileName('Plan: "Q1" / Q2', "png")).toBe("Plan Q1 Q2.png");
    expect(safeFileName("  ", "md")).toBe("map.md");
  });

  it("keeps pictures inside the browser's canvas limits", () => {
    expect(fitScale(1000, 800, 2)).toBe(2);
    const big = fitScale(12_000, 3_000, 4);
    expect(big * 12_000).toBeLessThanOrEqual(MAX_SIDE);
    const huge = fitScale(10_000, 10_000, 3);
    expect(huge * huge * 1e8).toBeLessThanOrEqual(MAX_PIXELS + 1);
  });

  it("tiles a large picture across pages", () => {
    expect(tilePages(100, 100, 500, 700)).toEqual([{ x: 0, y: 0 }]);
    expect(tilePages(1200, 800, 500, 700)).toEqual([
      { x: 0, y: 0 },
      { x: 500, y: 0 },
      { x: 1000, y: 0 },
      { x: 0, y: 700 },
      { x: 500, y: 700 },
      { x: 1000, y: 700 },
    ]);
  });
});

describe("SVG rendering", () => {
  it("draws a standalone SVG with the topics and the background", async () => {
    mockFetch(() => ({ status: 404 }));
    const sheet = sheetFrom({ Alpha: {}, Beta: {} }, "Centre");
    const out = await renderSheetSvg(sheet, { mode: "light" });
    expect(out.svg.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(out.svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    for (const title of ["Centre", "Alpha", "Beta"]) expect(out.svg).toContain(title);
    expect(out.width).toBeGreaterThan(0);
    const doc = new DOMParser().parseFromString(out.svg, "image/svg+xml");
    expect(doc.querySelector("parsererror")).toBeNull();
    expect(doc.querySelector("svg > rect")).not.toBeNull();

    const clear = await renderSheetSvg(sheet, { mode: "light", transparent: true });
    const clearDoc = new DOMParser().parseFromString(clear.svg, "image/svg+xml");
    expect(clearDoc.querySelector("svg > rect")).toBeNull();
  });

  it("inlines uploaded images and reports ones that can't load", async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).includes("good")
          ? new Response(png, { status: 200, headers: { "Content-Type": "image/png" } })
          : new Response(null, { status: 404 }),
      ),
    );
    const sheet = sheetFrom({ A: {}, B: {} }, "Root");
    sheet.topics["A"]!.image = {
      src: "/api/attachments/good",
      width: 40,
      height: 30,
      placement: "top",
    };
    sheet.topics["B"]!.image = {
      src: "/api/attachments/bad",
      width: 40,
      height: 30,
      placement: "top",
    };
    const out = await renderSheetSvg(sheet, { mode: "light" });
    expect(out.svg).toContain('href="data:image/png;base64,');
    expect(out.svg).not.toContain("/api/attachments/");
    expect(out.missingImages).toBe(1);
  });
});

async function openExport() {
  const trigger = await screen.findByRole("button", { name: /map menu/i });
  act(() => trigger.focus());
  await userEvent.keyboard("{Enter}");
  const menu = await screen.findByRole("menu");
  await userEvent.click(within(menu).getByRole("menuitem", { name: /export/i }));
  return screen.findByRole("dialog", { name: /export/i });
}

describe("export dialog", () => {
  it("exports the whole map as Markdown from the server after saving", async () => {
    const asked: string[] = [];
    await openEditor(undefined, (url) => {
      if (url.includes("/export?")) {
        asked.push(url);
        return { status: 200, body: "# Trip" };
      }
      return null;
    });
    const dialog = await openExport();
    await userEvent.click(within(dialog).getByLabelText(/^markdown/i));
    await userEvent.click(within(dialog).getByRole("button", { name: /^export$/i }));
    await waitFor(() => expect(downloads.map((d) => d.name)).toEqual(["Trip.md"]));
    expect(asked).toEqual(["/api/maps/m1/export?format=markdown"]);
  });

  it("exports PowerPoint and Mermaid from the server", async () => {
    const asked: string[] = [];
    await openEditor(undefined, (url) => {
      if (url.includes("/export?")) {
        asked.push(url);
        return { status: 200, body: "x" };
      }
      return null;
    });
    let dialog = await openExport();
    await userEvent.click(within(dialog).getByLabelText(/^powerpoint/i));
    await userEvent.click(within(dialog).getByRole("button", { name: /^export$/i }));
    await waitFor(() => expect(downloads.map((d) => d.name)).toEqual(["Trip.pptx"]));
    dialog = await openExport();
    await userEvent.click(within(dialog).getByLabelText(/^mermaid/i));
    await userEvent.click(within(dialog).getByRole("button", { name: /^export$/i }));
    await waitFor(() => expect(downloads.at(-1)?.name).toBe("Trip.mermaid.md"));
    expect(asked).toEqual([
      "/api/maps/m1/export?format=pptx",
      "/api/maps/m1/export?format=mermaid",
    ]);
  });

  it("exports the open sheet as CSV in the browser", async () => {
    await openEditor();
    const dialog = await openExport();
    await userEvent.click(within(dialog).getByLabelText(/csv table/i));
    await userEvent.click(within(dialog).getByRole("button", { name: /^export$/i }));
    await waitFor(() => expect(downloads.map((d) => d.name)).toEqual(["Trip.csv"]));
    const text = await readBlob(downloads[0]!.blob);
    expect(text).toContain("Level 1,Level 2,Level 3");
    expect(text).toContain(",,A1,");
  });

  it("exports an SVG of the open sheet", async () => {
    await openEditor();
    const dialog = await openExport();
    await userEvent.click(within(dialog).getByLabelText(/svg image/i));
    await userEvent.click(within(dialog).getByRole("button", { name: /^export$/i }));
    await waitFor(() => expect(downloads.map((d) => d.name)).toEqual(["Trip.svg"]));
    expect(await readBlob(downloads[0]!.blob)).toContain("<svg");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("shows PNG and PDF options only for those formats", async () => {
    await openEditor();
    const dialog = await openExport();
    expect(within(dialog).getByLabelText(/transparent background/i)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByLabelText(/^pdf/i));
    expect(within(dialog).queryByLabelText(/transparent background/i)).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText(/full size, several pages/i)).toBeInTheDocument();
  });
});

describe("import", () => {
  const imported = {
    id: "m9",
    title: "Product launch",
    folder_id: null,
    thumbnail_path: null,
    is_starred: false,
    archived_at: null,
    deleted_at: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    revision: 1,
  };

  function serveDashboard(skipped: string[], sent: FormData[]) {
    mockFetch((url, init) => {
      if (url.endsWith("/auth/me")) return { status: 200, body: sampleUser };
      if (url.endsWith("/api/import") && init?.method === "POST") {
        sent.push(init.body as FormData);
        return { status: 201, body: { map: imported, skipped } };
      }
      if (url.endsWith("/maps/m9")) return { status: 200, body: imported };
      return { status: 200, body: [] };
    });
  }

  it("uploads the file into the open folder and lists what was skipped", async () => {
    const sent: FormData[] = [];
    serveDashboard(["2 images", "Topic styles and themes (our default theme is used)"], sent);
    renderWithProviders(<AppRoutes />, "/maps?folder=f1");
    const input = await screen.findAllByTestId("import-input");
    const file = new File(["{}"], "launch.xmind");
    await userEvent.upload(input[0]!, file);
    const dialog = await screen.findByRole("dialog", { name: /imported “product launch”/i });
    expect(within(dialog).getByText("2 images")).toBeInTheDocument();
    expect(sent).toHaveLength(1);
    expect((sent[0]!.get("file") as File).name).toBe("launch.xmind");
    expect(sent[0]!.get("folder_id")).toBe("f1");
    await userEvent.click(within(dialog).getByRole("button", { name: /open map/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("shows the server's reason when a file can't be imported", async () => {
    mockFetch((url, init) => {
      if (url.endsWith("/auth/me")) return { status: 200, body: sampleUser };
      if (url.endsWith("/api/import") && init?.method === "POST") {
        return {
          status: 422,
          body: { error: { code: "import_failed", message: "This isn't a valid OPML file" } },
        };
      }
      return { status: 200, body: [] };
    });
    renderWithProviders(<AppRoutes />, "/maps");
    const [input] = await screen.findAllByTestId("import-input");
    await userEvent.upload(input!, new File(["<x"], "bad.opml"));
    await waitFor(() =>
      expect(useToastStore.getState().toasts.map((t) => t.message)).toContain(
        "This isn't a valid OPML file",
      ),
    );
  });
});
