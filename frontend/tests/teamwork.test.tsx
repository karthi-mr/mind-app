/** Comment threads, My tasks and the notification bell. */
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import type { AppNotification } from "@/api/notifications";
import { type TaskItem, taskGroup } from "@/api/tasks";
import { NotificationBell } from "@/components/NotificationBell";
import { MyTasks } from "@/features/dashboard/MyTasks";
import {
  addComment,
  commentThreads,
  deleteComment,
  openCommentCount,
  setThreadResolved,
} from "@/store/contentOps";
import { useDocStore } from "@/store/documentStore";
import { useUiStore } from "@/store/uiStore";
import type { Topic } from "@/types/sheet";
import { openEditor } from "./editorHarness";
import { sheetFrom } from "./fixtures";
import { mockFetch, renderWithProviders } from "./utils";

const at = new Date("2026-12-22T10:00:00Z");

describe("comment threads", () => {
  const sheet = () => sheetFrom({ A: {} }, "Trip");

  it("groups replies under their thread, and resolving hides them from the count", () => {
    const s = sheet();
    addComment(s, "A", "c1", "Budget?", at);
    addComment(s, "A", "c2", "Separate point", at);
    addComment(s, "A", "c3", "Yes, 2k", at, undefined, "c1");
    // A reply to a reply joins the same thread.
    addComment(s, "A", "c4", "Thanks", at, undefined, "c3");
    const comments = (s.topics.A as Topic).comments;
    expect(comments.map((c) => c.replyTo ?? null)).toEqual([null, null, "c1", "c1"]);
    expect(commentThreads(comments).map((t) => [t.root.id, t.replies.map((r) => r.id)])).toEqual([
      ["c1", ["c3", "c4"]],
      ["c2", []],
    ]);
    expect(openCommentCount(comments)).toBe(4);
    setThreadResolved(s, "A", "c4", true);
    expect(comments[0]?.resolved).toBe(true);
    expect(openCommentCount((s.topics.A as Topic).comments)).toBe(1);
  });

  it("deleting a thread's first comment deletes its replies", () => {
    const s = sheet();
    addComment(s, "A", "c1", "Budget?", at);
    addComment(s, "A", "c2", "Yes", at, undefined, "c1");
    addComment(s, "A", "c3", "Other", at);
    deleteComment(s, "A", "c1");
    expect((s.topics.A as Topic).comments.map((c) => c.id)).toEqual(["c3"]);
  });

  it("keeps a reply whose thread is gone as a thread of its own", () => {
    const threads = commentThreads([
      { id: "c2", text: "Orphan", createdAt: at.toISOString(), replyTo: "gone" },
    ]);
    expect(threads.map((t) => t.root.id)).toEqual(["c2"]);
  });

  it("replies and resolves from the inspector", async () => {
    useDocStore.getState().reset();
    useUiStore.setState({ inspectorOpen: true, inspectorTab: "topic", inspectorFocus: null });
    await openEditor(sheetFrom({ A: {} }, "Trip"));
    act(() => useDocStore.getState().select(["A"]));
    const topic = () => useDocStore.getState().sheet?.topics.A as Topic;
    await userEvent.type(screen.getByRole("textbox", { name: "New comment" }), "Budget?");
    fireEvent.click(screen.getByRole("button", { name: "Add comment" }));

    fireEvent.click(screen.getByRole("button", { name: "Reply" }));
    const reply = screen.getByRole("textbox", { name: "Reply" });
    expect(reply).toHaveFocus();
    await userEvent.type(reply, "About 2k");
    fireEvent.click(screen.getByRole("button", { name: /^Reply$/ }));
    expect(topic().comments.map((c) => [c.text, c.replyTo ?? null])).toEqual([
      ["Budget?", null],
      ["About 2k", topic().comments[0]?.id],
    ]);
    const thread = screen.getByRole("listitem", { name: "Comment thread" });
    expect(within(thread).getByText("About 2k")).toBeInTheDocument();
    expect(screen.getByText("Comments (2)")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Resolve" }));
    expect(topic().comments[0]?.resolved).toBe(true);
    expect(screen.queryByText("About 2k")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show 1 resolved thread" }));
    expect(screen.getByText("About 2k")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reopen" }));
    expect(topic().comments[0]?.resolved).toBe(false);
  });
});

const task = (over: Partial<TaskItem>): TaskItem => ({
  map_id: "m1",
  map_title: "Launch",
  sheet_id: "s1",
  sheet_title: "Sheet 1",
  topic_id: "t1",
  title: "Task",
  start: null,
  due: null,
  assignee: null,
  progress: null,
  done: false,
  can_edit: true,
  ...over,
});

describe("My tasks", () => {
  it("groups by due date in local days", () => {
    const today = new Date(2026, 11, 22, 23, 30); // late evening, local time
    expect(taskGroup({ due: "2026-12-21", done: false }, today)).toBe("overdue");
    expect(taskGroup({ due: "2026-12-22", done: false }, today)).toBe("today");
    expect(taskGroup({ due: "2026-12-29", done: false }, today)).toBe("week");
    expect(taskGroup({ due: "2026-12-30", done: false }, today)).toBe("later");
    expect(taskGroup({ due: null, done: false }, today)).toBe("undated");
    expect(taskGroup({ due: "2026-12-01", done: true }, today)).toBe("done");
  });

  it("lists tasks by group and ticks them done", async () => {
    const yesterday = new Date(Date.now() - 86_400_000);
    const pad = (n: number) => String(n).padStart(2, "0");
    const iso = `${yesterday.getFullYear()}-${pad(yesterday.getMonth() + 1)}-${pad(yesterday.getDate())}`;
    let list = [
      task({ topic_id: "t1", title: "Send invites", due: iso, assignee: "Sam" }),
      task({ topic_id: "t2", title: "Read brief", map_title: "Theirs", can_edit: false }),
    ];
    const patched: unknown[] = [];
    mockFetch((url, init) => {
      if (url.includes("/tasks/s1/t1") && init?.method === "PATCH") {
        patched.push(JSON.parse(String(init.body)));
        list = list.map((t) => (t.topic_id === "t1" ? { ...t, done: true } : t));
        return { status: 200, body: { revision: 2 } };
      }
      if (url.includes("/tasks")) return { status: 200, body: list.filter((t) => !t.done) };
      return { status: 404, body: {} };
    });
    renderWithProviders(<MyTasks />);
    const overdue = await screen.findByRole("list", { name: "Overdue" });
    expect(within(overdue).getByText("Send invites")).toBeInTheDocument();
    expect(within(overdue).getByText(/Launch · Sam/)).toBeInTheDocument();
    const undated = screen.getByRole("list", { name: "No due date" });
    expect(within(undated).getByRole("checkbox", { name: "Mark done: Read brief" })).toBeDisabled();
    expect(within(undated).getByRole("link", { name: /Read brief/ })).toHaveAttribute(
      "href",
      "/maps/m1?sheet=s1&topic=t2",
    );
    expect(screen.getByText(/2 open tasks/)).toBeInTheDocument();

    fireEvent.click(within(overdue).getByRole("checkbox", { name: "Mark done: Send invites" }));
    await waitFor(() => expect(patched).toEqual([{ done: true }]));
    await waitFor(() => expect(screen.queryByText("Send invites")).not.toBeInTheDocument());
  });
});

describe("notification bell", () => {
  const note = (over: Partial<AppNotification>): AppNotification => ({
    id: "n1",
    kind: "mention",
    map_id: "m1",
    map_title: "Plan",
    sheet_id: "s1",
    topic_id: "t1",
    actor_name: "Ann",
    text: "@Me take a look",
    created_at: "2026-12-22T10:00:00Z",
    read: false,
    ...over,
  });

  beforeEach(() => {
    let items = [
      note({}),
      note({
        id: "n2",
        kind: "shared",
        sheet_id: null,
        topic_id: null,
        text: "Plan · you can edit",
      }),
    ];
    mockFetch((url, init) => {
      if (url.endsWith("/notifications/read")) {
        const ids = (JSON.parse(String(init?.body)) as { ids?: string[] }).ids;
        items = items.map((n) => (!ids || ids.includes(n.id) ? { ...n, read: true } : n));
        return { status: 204 };
      }
      if (url.endsWith("/notifications")) {
        return { status: 200, body: { items, unread: items.filter((n) => !n.read).length } };
      }
      return { status: 404, body: {} };
    });
  });

  const renderBell = () =>
    renderWithProviders(
      <Routes>
        <Route path="/maps" element={<NotificationBell />} />
        <Route path="/maps/:id" element={<div>Opened map</div>} />
      </Routes>,
      "/maps",
    );

  it("shows the unread count and opens what a notification is about", async () => {
    renderBell();
    const bell = await screen.findByRole("button", { name: "Notifications (2 unread)" });
    await userEvent.click(bell);
    expect(await screen.findAllByText("Ann")).toHaveLength(2);
    expect(screen.getByText(/mentioned you in Plan/)).toBeInTheDocument();
    expect(screen.getByText(/shared a map with you/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("menuitem", { name: /take a look/ }));
    expect(await screen.findByText("Opened map")).toBeInTheDocument();
  });

  it("marks everything read", async () => {
    renderBell();
    await userEvent.click(await screen.findByRole("button", { name: "Notifications (2 unread)" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Mark all read" }));
    // The list stays open, with nothing left unread.
    await waitFor(() => expect(screen.queryByText("Unread")).not.toBeInTheDocument());
    expect(screen.queryByRole("menuitem", { name: "Mark all read" })).not.toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(await screen.findByRole("button", { name: "Notifications" })).toBeInTheDocument();
  });
});
