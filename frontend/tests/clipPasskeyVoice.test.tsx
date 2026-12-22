/** The web clipper, passkeys, voice notes and the PDF text rules. */
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AppRoutes } from "@/app/routes";
import { bookmarklet, parseClip } from "@/features/clipper/clip";
import { voiceNoteName } from "@/features/inspector/sections/voice";
import { fitsPdfFont, pdfFont } from "@/io/vectorPdf";
import { fromBase64Url, passkeyError, passkeyProblem, toBase64Url } from "@/lib/webauthn";
import { mockFetch, renderWithProviders, sampleUser } from "./utils";

const CLIP = "#t=Good%20page&u=https%3A%2F%2Fexample.com%2Fa&s=Chosen%20words";

describe("web clipper", () => {
  it("passes the page along after the #, and drops unsafe addresses", () => {
    const code = bookmarklet("http://localhost:8090");
    expect(code).toContain('window.open("http://localhost:8090/clip#"');
    expect(parseClip(CLIP)).toEqual({
      title: "Good page",
      url: "https://example.com/a",
      text: "Chosen words",
    });
    expect(parseClip("#t=x&u=javascript%3Aalert(1)").url).toBe("");
  });

  it("runs as a bookmark on a page", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    document.title = "A & B";
    new Function(bookmarklet("http://localhost").replace(/^javascript:/, ""))();
    const url = new URL(String(open.mock.calls[0]![0]));
    expect(parseClip(url.hash)).toMatchObject({ title: "A & B", url: window.location.href });
  });

  it("asks you to sign in, then saves the clip", async () => {
    let signedIn = false;
    let sent: unknown;
    mockFetch((url, init) => {
      if (url.endsWith("/auth/login")) {
        signedIn = true;
        return { status: 200, body: sampleUser };
      }
      if (url.endsWith("/auth/me"))
        return signedIn
          ? { status: 200, body: sampleUser }
          : { status: 401, body: { error: { code: "unauthorized", message: "Sign in" } } };
      if (url.endsWith("/capture/clip")) {
        sent = JSON.parse(String(init?.body));
        return { status: 200, body: { map_id: "m1", map_title: "Inbox", added: 1 } };
      }
      if (url.includes("/maps")) return { status: 200, body: [] };
      return { status: 404 };
    });
    renderWithProviders(<AppRoutes />, `/clip${CLIP}`);
    await userEvent.type(await screen.findByLabelText("Email"), "me@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "password123");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByLabelText("Title")).toHaveValue("Good page");
    await userEvent.click(screen.getByRole("button", { name: "Save clip" }));
    await screen.findByRole("link", { name: "Open the map" });
    expect(sent).toEqual({
      title: "Good page",
      url: "https://example.com/a",
      text: "Chosen words",
    });
  });
});

describe("passkeys", () => {
  it("converts bytes to web-safe text and back", () => {
    const bytes = new Uint8Array([0, 251, 255, 62, 63, 1]);
    const text = toBase64Url(bytes.buffer);
    expect(text).not.toMatch(/[+/=]/);
    expect([...new Uint8Array(fromBase64Url(text))]).toEqual([...bytes]);
  });

  it("explains where they can't work, and stays quiet when you cancel", () => {
    expect(passkeyProblem("192.168.1.5")).toMatch(/not by IP address/);
    expect(passkeyProblem("[::1]")).toMatch(/not by IP address/);
    expect(passkeyError(new DOMException("", "NotAllowedError"))).toBeNull();
    expect(passkeyError(new DOMException("", "InvalidStateError"))).toMatch(/already/);
  });

  it("hides the sign-in button where the browser has no passkeys", async () => {
    mockFetch(() => ({ status: 401, body: { error: { code: "unauthorized", message: "" } } }));
    renderWithProviders(<AppRoutes />, "/login");
    await waitFor(() => expect(screen.getByLabelText("Email")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: /passkey/i })).not.toBeInTheDocument();
  });
});

describe("voice notes and PDF text", () => {
  it("names a recording by its date and time", () => {
    expect(voiceNoteName(new Date(2026, 0, 5, 9, 7), "weba")).toBe(
      "Voice note 2026-01-05 09.07.weba",
    );
  });

  it("knows which text PDF fonts can draw", () => {
    expect(fitsPdfFont("Café – 50% “off” €5")).toBe(true);
    for (const text of ["வணக்கம்", "₹500", "🎉", "日本"]) expect(fitsPdfFont(text)).toBe(false);
    expect(pdfFont("Georgia, serif")).toBe("times");
    expect(pdfFont("ui-monospace, Menlo")).toBe("courier");
    expect(pdfFont("Inter, sans-serif")).toBe("helvetica");
  });
});
