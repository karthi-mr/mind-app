import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { ApiError } from "@/api/client";
import { SaveController, type SaveStatus } from "@/features/editor/saveController";
import { LiveConnection } from "@/features/live/connection";
import { useLiveStore } from "@/features/live/liveStore";
import { DashboardPage } from "@/pages/DashboardPage";
import { useDocStore } from "@/store/documentStore";
import { addChild, blankSheet, setTitle } from "@/store/topicOps";
import { useUiStore } from "@/store/uiStore";
import type { SheetContent } from "@/types/sheet";
import { openEditor, saved, type ExtraRoute } from "../editorHarness";
import { sheetFrom } from "../fixtures";
import { mockFetch, renderWithProviders, sampleUser } from "../utils";

/** A WebSocket the test drives: `emit` delivers a server message. */
class FakeSocket {
  static readonly OPEN = 1;
  static instances: FakeSocket[] = [];
  readyState = 1;
  sent: unknown[] = [];
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  constructor(readonly url: string) {
    FakeSocket.instances.push(this);
  }
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.readyState = 3;
  }
  emit(message: unknown) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
}

const original = globalThis.WebSocket;
beforeEach(() => {
  FakeSocket.instances = [];
  globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket;
  useLiveStore.getState().reset();
});
afterEach(() => {
  globalThis.WebSocket = original;
  useDocStore.getState().setReadOnly(false);
});

const ann = {
  clientId: "p1",
  userId: "u2",
  name: "Ann Lee",
  color: "#e11d48",
  role: "editor",
  sheetId: "s1",
  cursor: { x: 10, y: 20 },
  selection: ["B"],
};
const welcome = {
  type: "welcome",
  clientId: "me1",
  self: { clientId: "me1", userId: "u1", name: "Me", color: "#2563eb", role: "owner" },
  peers: [ann],
};
const members = [
  { user_id: "u1", display_name: "Me", email: "me@example.com", role: "owner" },
  { user_id: "u2", display_name: "Ann Lee", email: "ann@example.com", role: "editor" },
];

describe("SaveController with live merging", () => {
  it("merges and retries on a conflict, and asks the user only when that fails", async () => {
    const doc = { content: blankSheet(), revision: 1, changeId: 1 };
    const statuses: SaveStatus[] = [];
    let attempts = 0;
    const ctl = new SaveController(
      {
        snapshot: () => ({ ...doc }),
        save: async (_c, rev) => {
          attempts += 1;
          if (rev < 3) throw new ApiError(409, "conflict", "out of date");
          return { revision: rev + 1 };
        },
        onSaved: (rev) => {
          doc.revision = rev;
        },
        onStatus: (s) => statuses.push(s),
        onConflict: async () => {
          doc.revision = 3; // what merging with the server's copy does
          return true;
        },
      },
      0,
    );
    await ctl.flush();
    await vi.waitFor(() => expect(statuses.at(-1)).toBe("saved"));
    expect(attempts).toBe(2);
    expect(doc.revision).toBe(4);
    expect(statuses).not.toContain("conflict");

    const failing = new SaveController(
      {
        snapshot: () => ({ ...doc, changeId: 9 }),
        save: async () => {
          throw new ApiError(409, "conflict", "out of date");
        },
        onSaved: () => {},
        onStatus: (s) => statuses.push(s),
        onConflict: async () => false,
      },
      0,
    );
    await failing.flush();
    expect(failing.currentStatus).toBe("conflict");
  });
});

describe("LiveConnection", () => {
  it("tracks who is here and throttles presence", async () => {
    vi.useFakeTimers();
    const onSaved = vi.fn();
    const conn = new LiveConnection("m1", {
      onSaved,
      onSheets: vi.fn(),
      onMembers: vi.fn(),
      onRemoved: vi.fn(),
      onReconnect: vi.fn(),
    });
    const sock = FakeSocket.instances[0] as FakeSocket;
    expect(sock.url).toMatch(/\/api\/maps\/m1\/live$/);
    sock.emit(welcome);
    expect(useLiveStore.getState().status).toBe("live");
    expect(Object.keys(useLiveStore.getState().peers)).toEqual(["p1"]);
    sock.emit({ type: "presence", clientId: "p1", cursor: { x: 5, y: 6 } });
    expect(useLiveStore.getState().peers.p1?.cursor).toEqual({ x: 5, y: 6 });
    sock.emit({ type: "saved", sheetId: "s1", revision: 7 });
    expect(onSaved).toHaveBeenCalledWith("s1", 7);
    sock.emit({ type: "leave", clientId: "p1" });
    expect(useLiveStore.getState().peers).toEqual({});

    sock.sent = [];
    conn.setPresence({ cursor: { x: 1, y: 1 } });
    conn.setPresence({ cursor: { x: 2, y: 2 } });
    vi.advanceTimersByTime(100);
    expect(sock.sent).toEqual([
      { type: "presence", sheetId: null, cursor: { x: 2, y: 2 }, selection: [], editing: null },
    ]);
    conn.close();
    expect(useLiveStore.getState().status).toBe("off");
    vi.useRealTimers();
  });
});

describe("live editing in the editor", () => {
  const liveRoutes =
    (remote: { current: { content: SheetContent; revision: number } | null }): ExtraRoute =>
    (url, init) => {
      if (url.endsWith("/auth/me")) return { status: 200, body: sampleUser };
      if (url.endsWith("/maps/m1/members")) return { status: 200, body: members };
      if (url.endsWith("/sheets/s1") && !init?.method && remote.current) {
        return {
          status: 200,
          body: {
            id: "s1",
            map_id: "m1",
            title: "Sheet 1",
            position: 0,
            updated_at: "",
            ...remote.current,
          },
        };
      }
      return null;
    };

  it("shows who else is here, with their cursor and selection", async () => {
    await openEditor(undefined, liveRoutes({ current: null }));
    const sock = FakeSocket.instances.at(-1) as FakeSocket;
    act(() => sock.emit(welcome));
    expect(await screen.findByRole("group", { name: "Also here: Ann Lee" })).toBeInTheDocument();
    const cursors = screen.getByTestId("live-cursors");
    expect(within(cursors as unknown as HTMLElement).getByText("Ann Lee")).toBeInTheDocument();
    // Our own selection goes out as presence.
    act(() => useDocStore.getState().select(["A"]));
    await waitFor(() =>
      expect(sock.sent).toContainEqual(expect.objectContaining({ selection: ["A"] })),
    );
  });

  it("merges someone else's save with unsaved edits, then saves both", async () => {
    const base = sheetFrom({ A: { A1: {} }, B: {} }, "Trip");
    const remote: { current: { content: SheetContent; revision: number } | null } = {
      current: null,
    };
    await openEditor(base, liveRoutes(remote));
    const sock = FakeSocket.instances.at(-1) as FakeSocket;
    act(() => sock.emit(welcome));

    act(() => {
      useDocStore.getState().commit("Rename", (d) => setTitle(d, "A", "Mine"));
    });
    const theirs = structuredClone(base);
    addChild(theirs, theirs.rootTopicId, "R1", "From Ann");
    remote.current = { content: theirs, revision: 2 };
    act(() => sock.emit({ type: "saved", sheetId: "s1", revision: 2 }));

    await waitFor(() => expect(useDocStore.getState().sheet?.topics.R1?.title).toBe("From Ann"));
    expect(useDocStore.getState().sheet?.topics.A?.title).toBe("Mine");
    expect(useDocStore.getState().revision).toBe(2);
    await waitFor(() => expect(saved.at(-1)?.revision).toBe(2));
    const last = saved.at(-1)?.content as SheetContent;
    expect(last.topics.R1?.title).toBe("From Ann");
    expect(last.topics.A?.title).toBe("Mine");
    // Saves carry this tab's id so the server doesn't echo them back.
    const put = (fetch as unknown as Mock).mock.calls.find(
      ([, init]) => (init as RequestInit | undefined)?.method === "PUT",
    );
    expect(new Headers((put?.[1] as RequestInit).headers).get("X-Live-Client")).toBe("me1");
  });

  it("lets a viewer look but not change anything", async () => {
    const canvas = await openEditor(undefined, (url) =>
      url.endsWith("/maps/m1")
        ? {
            status: 200,
            body: {
              id: "m1",
              title: "Trip",
              folder_id: null,
              thumbnail_path: null,
              is_starred: false,
              archived_at: null,
              deleted_at: null,
              created_at: "2026-01-01T00:00:00Z",
              updated_at: "2026-01-01T00:00:00Z",
              revision: 1,
              role: "viewer",
              owner_name: "Ann",
            },
          }
        : null,
    );
    expect(await screen.findByText("View only")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Map title" })).not.toBeInTheDocument();
    const before = Object.keys(useDocStore.getState().sheet?.topics ?? {}).length;
    fireEvent.keyDown(canvas, { key: "Tab" });
    expect(Object.keys(useDocStore.getState().sheet?.topics ?? {})).toHaveLength(before);
  });

  it("shares the map with someone by email", async () => {
    const posted: unknown[] = [];
    await openEditor(undefined, (url, init) => {
      if (url.endsWith("/maps/m1/members") && init?.method === "POST") {
        posted.push(JSON.parse(String(init.body)));
        return { status: 201, body: members };
      }
      if (url.endsWith("/maps/m1/members")) return { status: 200, body: [members[0]] };
      if (url.endsWith("/auth/me")) return { status: 200, body: sampleUser };
      return null;
    });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Map menu" }));
    await user.click(await screen.findByRole("menuitem", { name: /Share with people/ }));
    const dialog = await screen.findByRole("dialog", { name: "Share with people" });
    await user.type(within(dialog).getByLabelText("Email"), "ann@example.com");
    await user.click(within(dialog).getByRole("button", { name: "Share" }));
    await waitFor(() => expect(posted).toEqual([{ email: "ann@example.com", role: "editor" }]));
    expect(await within(dialog).findByText("ann@example.com")).toBeInTheDocument();
    expect(within(dialog).getByRole("combobox", { name: "Access for Ann Lee" })).toHaveValue(
      "editor",
    );
  });

  it("suggests people for @mentions and records who was mentioned", async () => {
    await openEditor(undefined, liveRoutes({ current: null }));
    act(() => {
      useDocStore.getState().select(["A"]);
      useUiStore.getState().openInspector("topic", "comments");
    });
    const box = await screen.findByRole("textbox", { name: "New comment" });
    await waitFor(() => expect(box).toHaveAttribute("placeholder", expect.stringMatching(/@/)));
    fireEvent.change(box, { target: { value: "Hi @an", selectionStart: 6 } });
    const option = await screen.findByRole("option", { name: "@Ann Lee" });
    fireEvent.mouseDown(option);
    expect(box).toHaveValue("Hi @Ann Lee ");
    fireEvent.click(screen.getByRole("button", { name: "Add comment" }));
    const comment = useDocStore.getState().sheet?.topics.A?.comments[0];
    expect(comment).toMatchObject({ authorName: "Me", authorId: "u1", mentions: ["u2"] });
  });
});

describe("dashboard", () => {
  const route = (extra: Record<string, unknown>) =>
    mockFetch((url) => {
      for (const [path, body] of Object.entries(extra)) {
        if (url.includes(path)) return { status: 200, body };
      }
      if (url.endsWith("/auth/me")) return { status: 200, body: sampleUser };
      return { status: 200, body: [] };
    });
  const renderDashboard = (path: string) =>
    renderWithProviders(
      <Routes>
        <Route path="/maps" element={<DashboardPage />} />
        <Route path="/maps/:mapId" element={<div>Opened</div>} />
      </Routes>,
      path,
    );

  it("lists maps shared with you, with their owner and your access", async () => {
    route({
      "/maps?": [
        {
          id: "m9",
          title: "Launch",
          folder_id: null,
          thumbnail_path: null,
          is_starred: false,
          archived_at: null,
          deleted_at: null,
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-01T00:00:00Z",
          revision: 3,
          role: "editor",
          owner_name: "Ann",
        },
      ],
    });
    renderDashboard("/maps?view=shared");
    expect(await screen.findByText("Ann's map · you can edit")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Star Launch/ })).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Actions for Launch" }));
    expect(await screen.findByRole("menuitem", { name: /Leave map/ })).toBeInTheDocument();
  });

  it("lists comments that mention you", async () => {
    route({
      "/mentions": [
        {
          map_id: "m9",
          map_title: "Launch",
          sheet_id: "s9",
          sheet_title: "Sheet 1",
          topic_id: "t_x",
          topic_title: "Pricing",
          comment_id: "c1",
          text: "@Me can you check this?",
          author_name: "Ann",
          created_at: "2026-12-22T10:00:00Z",
        },
      ],
    });
    renderDashboard("/maps?mentions=1");
    const link = await screen.findByRole("link", { name: /can you check this/ });
    expect(link).toHaveAttribute("href", "/maps/m9?sheet=s9&topic=t_x");
    expect(link).toHaveTextContent("Ann · Launch · Pricing");
  });
});
