import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { AppRoutes } from "@/app/routes";
import { TwoStepSettings } from "@/components/TwoStepSettings";
import { mockFetch, renderWithProviders, sampleUser } from "./utils";

const body = (init?: RequestInit) => JSON.parse(String(init?.body)) as Record<string, unknown>;

describe("two-step sign-in", () => {
  it("asks for a code after the password", async () => {
    let signedIn = false;
    const sent: unknown[] = [];
    mockFetch((url, init) => {
      if (url.endsWith("/auth/login")) {
        const input = body(init);
        sent.push(input.code);
        if (!input.code)
          return { status: 401, body: { error: { code: "code_required", message: "Enter it" } } };
        if (input.code !== "123456")
          return { status: 403, body: { error: { code: "wrong_code", message: "Not right" } } };
        signedIn = true;
        return { status: 200, body: sampleUser };
      }
      if (url.endsWith("/auth/me"))
        return signedIn ? { status: 200, body: sampleUser } : { status: 401 };
      return signedIn ? { status: 200, body: [] } : { status: 401 };
    });
    renderWithProviders(<AppRoutes />, "/login");
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Email"), "me@example.com");
    await user.type(screen.getByLabelText("Password"), "correct-horse");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    const code = await screen.findByLabelText("Code");
    expect(screen.queryByRole("alert")).toBeNull(); // needing a code isn't an error
    await user.type(code, "000000{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("Not right");
    expect(code).toHaveValue("");
    await user.type(code, "123456{Enter}");
    expect((await screen.findAllByRole("button", { name: /new map/i })).length).toBeGreaterThan(0);
    expect(sent).toEqual([undefined, "000000", "123456"]);
  });

  it("sets up, shows recovery codes once, and turns off", async () => {
    let on = false;
    mockFetch((url, init) => {
      if (url.endsWith("/two-step/setup"))
        return { status: 200, body: { secret: "ABCDEFGH", qr: "data:image/svg+xml,x" } };
      if (url.endsWith("/two-step/enable")) {
        on = true;
        return { status: 200, body: { recovery_codes: ["aaaaa-bbbbb", "ccccc-ddddd"] } };
      }
      if (url.endsWith("/two-step/disable")) {
        expect(body(init)).toEqual({ password: "pw", code: "654321" });
        on = false;
        return { status: 204 };
      }
      if (url.endsWith("/auth/two-step"))
        return {
          status: 200,
          body: on
            ? { enabled_at: "2026-12-22T00:00:00Z", recovery_codes_left: 2 }
            : { enabled_at: null, recovery_codes_left: 0 },
        };
      return { status: 200, body: sampleUser };
    });
    renderWithProviders(<TwoStepSettings />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Set up" }));
    await user.type(screen.getByLabelText("Your password"), "pw{Enter}");
    expect(await screen.findByAltText(/QR code/)).toBeInTheDocument();
    expect(screen.getByText("ABCD EFGH")).toBeInTheDocument();
    await user.type(screen.getByLabelText("6-digit code"), "123456{Enter}");
    expect(await screen.findByText("aaaaa-bbbbb")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "I've saved them" }));
    expect(screen.queryByText("aaaaa-bbbbb")).toBeNull();
    expect(await screen.findByText("2 recovery codes left.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Turn off" }));
    await user.type(screen.getByLabelText("Your password"), "pw");
    await user.type(screen.getByLabelText(/Code from your app/), "654321{Enter}");
    await waitFor(() => expect(screen.getByRole("button", { name: "Set up" })).toBeInTheDocument());
  });
});
