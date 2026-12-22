import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { SettingsPage } from "@/pages/SettingsPage";
import { mockFetch, renderWithProviders, sampleUser } from "./utils";

function open(handler: Parameters<typeof mockFetch>[0]) {
  const fetch = mockFetch((url, init) => {
    if (url.endsWith("/auth/me") && !init?.method) return { status: 200, body: sampleUser };
    return handler(url, init);
  });
  renderWithProviders(
    <Routes>
      <Route path="/settings" element={<SettingsPage />} />
      <Route path="/login" element={<p>Login page</p>} />
    </Routes>,
    "/settings",
  );
  return fetch;
}

const body = (init?: RequestInit) => JSON.parse(String(init?.body)) as Record<string, unknown>;

describe("settings page", () => {
  it("asks for the current password only when the email changes", async () => {
    let sent: Record<string, unknown> = {};
    open((url, init) => {
      if (url.endsWith("/auth/me") && init?.method === "PATCH") {
        sent = body(init);
        return { status: 200, body: { ...sampleUser, ...sent } };
      }
      return { status: 404 };
    });
    const user = userEvent.setup();
    const email = await screen.findByLabelText("Email");
    await waitFor(() => expect(email).toHaveValue("me@example.com"));
    expect(screen.queryByLabelText(/Current password \(needed/)).toBeNull();
    await user.clear(email);
    await user.type(email, "new@example.com");
    await user.type(screen.getByLabelText(/Current password \(needed/), "secret-pass");
    await user.click(screen.getByRole("button", { name: "Save profile" }));
    await waitFor(() =>
      expect(sent).toMatchObject({ email: "new@example.com", current_password: "secret-pass" }),
    );
  });

  it("checks the repeated password before sending", async () => {
    const fetch = open(() => ({ status: 200, body: sampleUser }));
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Current password"), "old-password");
    await user.type(screen.getByLabelText("New password"), "new-password-1");
    await user.type(screen.getByLabelText("Repeat new password"), "new-password-2");
    await user.click(screen.getByRole("button", { name: "Change password" }));
    expect(await screen.findByText("The new passwords don't match.")).toBeInTheDocument();
    expect(fetch.mock.calls.some(([u]) => String(u).endsWith("/auth/password"))).toBe(false);
  });

  it("deletes the account only after the checkbox and goes to sign-in", async () => {
    let deleted = "";
    open((url, init) => {
      if (url.endsWith("/auth/delete")) {
        deleted = String(body(init).password);
        return { status: 204 };
      }
      return { status: 404 };
    });
    const user = userEvent.setup();
    const button = await screen.findByRole("button", { name: "Delete my account" });
    expect(button).toBeDisabled();
    const passwords = screen.getAllByLabelText("Password");
    await user.type(passwords[passwords.length - 1]!, "secret-pass");
    await user.click(screen.getByRole("checkbox", { name: /I understand/ }));
    await user.click(button);
    expect(await screen.findByText("Login page")).toBeInTheDocument();
    expect(deleted).toBe("secret-pass");
  });
});
