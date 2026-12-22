import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { CommandPalette } from "@/features/palette/CommandPalette";
import { matchScore, usePaletteStore } from "@/features/palette/paletteStore";
import { useUiStore } from "@/store/uiStore";
import { mockFetch, renderWithProviders, sampleUser } from "./utils";

const maps = [
  { id: "m1", title: "Trip to Lisbon", revision: 1 },
  { id: "m2", title: "Budget", revision: 1 },
];

function setup(
  extra?: (url: string, init?: RequestInit) => { status: number; body?: unknown } | null,
) {
  const fetch = mockFetch((url, init) => {
    const handled = extra?.(url, init);
    if (handled) return handled;
    if (url.endsWith("/auth/me")) return { status: 200, body: sampleUser };
    if (url.includes("/maps?")) return { status: 200, body: maps };
    if (url.includes("/search?")) {
      return {
        status: 200,
        body: [
          {
            map_id: "m2",
            map_title: "Budget",
            sheet_id: "s9",
            sheet_title: "Sheet 1",
            topic_id: "t_x",
            text: "Flights",
          },
        ],
      };
    }
    return { status: 404 };
  });
  renderWithProviders(
    <>
      <Routes>
        <Route path="/maps" element={<p>Dashboard</p>} />
        <Route path="/maps/:id" element={<p>Editor</p>} />
        <Route path="/settings" element={<p>Settings page</p>} />
      </Routes>
      <CommandPalette />
    </>,
    "/maps",
  );
  return fetch;
}

beforeEach(() => usePaletteStore.setState({ open: false, captureOpen: false, captureText: "" }));

describe("matchScore", () => {
  it("ranks direct and word-start matches above scattered ones", () => {
    expect(matchScore("set", "Settings")).toBeGreaterThan(matchScore("set", "Reset style"));
    expect(matchScore("rst", "Reset style")).toBeGreaterThan(0);
    expect(matchScore("xyz", "Settings")).toBe(-1);
    expect(matchScore("", "anything")).toBe(0);
  });
});

describe("command palette", () => {
  it("opens with Mod+P and runs a command with the keyboard", async () => {
    setup();
    await waitFor(() => expect(usePaletteStore.getState().providers.global).toBeDefined());
    fireEvent.keyDown(window, { key: "p", ctrlKey: true });
    const input = await screen.findByRole("combobox", { name: /Search commands/ });
    await userEvent.type(input, "theme dark");
    expect(screen.getAllByRole("option")[0]).toHaveTextContent("Theme: dark");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(useUiStore.getState().themePreference).toBe("dark");
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("finds maps and topics and opens them", async () => {
    setup();
    act(() => usePaletteStore.getState().setOpen(true));
    const input = await screen.findByRole("combobox", { name: /Search commands/ });
    await userEvent.type(input, "lisb");
    fireEvent.click(await screen.findByRole("option", { name: /Trip to Lisbon/ }));
    expect(await screen.findByText("Editor")).toBeInTheDocument();
    act(() => usePaletteStore.getState().setOpen(true));
    await userEvent.type(await screen.findByRole("combobox"), "flights");
    expect(await screen.findByRole("option", { name: /Flights.*Budget/ })).toBeInTheDocument();
  });

  it("captures an idea into the Inbox map", async () => {
    let sent: unknown = null;
    setup((url, init) => {
      if (url.endsWith("/capture")) {
        sent = JSON.parse(String(init?.body));
        return { status: 201, body: { map_id: "m3", map_title: "Inbox", added: 1 } };
      }
      return null;
    });
    act(() => usePaletteStore.getState().setOpen(true));
    await userEvent.type(await screen.findByRole("combobox"), "Call the venue");
    fireEvent.click(await screen.findByRole("option", { name: /Capture “Call the venue”/ }));
    const ideas = await screen.findByRole("textbox", { name: "Ideas" });
    expect(ideas).toHaveValue("Call the venue");
    fireEvent.click(screen.getByRole("button", { name: "Add ideas" }));
    await waitFor(() => expect(sent).toEqual({ text: "Call the venue" }));
    expect(await screen.findByRole("link", { name: "Open “Inbox”" })).toBeInTheDocument();
  });
});
