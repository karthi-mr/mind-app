import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { AppRoutes } from "@/app/routes";
import { mockFetch, renderWithProviders, sampleUser } from "./utils";

describe("auth flow", () => {
  it("redirects anonymous users to the login page", async () => {
    mockFetch(() => ({ status: 401, body: { error: { code: "unauthorized", message: "no" } } }));
    renderWithProviders(<AppRoutes />, "/maps");
    expect(await screen.findByRole("heading", { name: /sign in/i })).toBeInTheDocument();
  });

  it("shows the server error on bad credentials", async () => {
    mockFetch((url) =>
      url.endsWith("/auth/login")
        ? {
            status: 401,
            body: {
              error: { code: "invalid_credentials", message: "Incorrect email or password" },
            },
          }
        : { status: 401, body: { error: { code: "unauthorized", message: "no" } } },
    );
    renderWithProviders(<AppRoutes />, "/login");
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/email/i), "me@example.com");
    await user.type(screen.getByLabelText(/password/i), "wrong-password");
    await user.click(screen.getByRole("button", { name: /sign in/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Incorrect email or password");
  });

  it("logs in and lands on the dashboard", async () => {
    let loggedIn = false;
    mockFetch((url) => {
      if (url.endsWith("/auth/login")) {
        loggedIn = true;
        return { status: 200, body: sampleUser };
      }
      if (url.endsWith("/auth/me"))
        return loggedIn ? { status: 200, body: sampleUser } : { status: 401 };
      if (url.includes("/maps")) return { status: 200, body: [] };
      return { status: 401 };
    });
    renderWithProviders(<AppRoutes />, "/login");
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/email/i), "me@example.com");
    await user.type(screen.getByLabelText(/password/i), "correct-horse");
    await user.click(screen.getByRole("button", { name: /sign in/i }));
    await waitFor(() => expect(screen.getByText(/don't have any maps yet/i)).toBeInTheDocument());
  });

  it("validates password length before registering", async () => {
    const fetchSpy = mockFetch(() => ({ status: 401 }));
    renderWithProviders(<AppRoutes />, "/register");
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/name/i), "Me");
    await user.type(screen.getByLabelText(/email/i), "me@example.com");
    await user.type(screen.getByLabelText(/password/i), "short");
    await user.click(screen.getByRole("button", { name: /create account/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/at least 8/);
    expect(fetchSpy.mock.calls.some(([u]) => String(u).endsWith("/auth/register"))).toBe(false);
  });
});
