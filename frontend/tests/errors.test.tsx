import { act, fireEvent, render, screen } from "@testing-library/react";
import { useEffect, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/api/client";
import { ErrorBoundary, isStaleBuildError } from "@/components/ErrorBoundary";
import { describeUnhandled } from "@/lib/globalErrors";

let explode = true;
function Fragile({ label }: { label: string }) {
  if (explode) throw new Error(`broken ${label}`);
  return <p>{label} works</p>;
}

describe("ErrorBoundary", () => {
  it("contains an error to its area and recovers with Try again", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    explode = true;
    render(
      <div>
        <p>Rest of the editor</p>
        <ErrorBoundary area="inspector">
          <Fragile label="inspector" />
        </ErrorBoundary>
      </div>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("The inspector hit a problem.");
    expect(screen.getByRole("alert")).toHaveTextContent("broken inspector");
    expect(screen.getByText("Rest of the editor")).toBeInTheDocument();
    explode = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByText("inspector works")).toBeInTheDocument();
  });

  it("clears the error when its reset keys change", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    explode = true;
    const view: { set: (v: string) => void } = { set: () => {} };
    function Host() {
      const [name, set] = useState("gantt");
      useEffect(() => {
        view.set = set;
      }, []);
      return (
        <ErrorBoundary area="view" resetKeys={[name]}>
          <Fragile label={name} />
        </ErrorBoundary>
      );
    }
    render(<Host />);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    explode = false;
    act(() => view.set("outline"));
    expect(screen.getByText("outline works")).toBeInTheDocument();
  });

  it("recognises a stale build and offers a reload", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const stale = new TypeError("Failed to fetch dynamically imported module: /assets/x.js");
    expect(isStaleBuildError(stale)).toBe(true);
    expect(isStaleBuildError(new Error("nope"))).toBe(false);
    function Stale(): never {
      throw stale;
    }
    render(
      <ErrorBoundary>
        <Stale />
      </ErrorBoundary>,
    );
    expect(screen.getByRole("heading")).toHaveTextContent("A new version is available");
  });
});

describe("unhandled promise rejections", () => {
  it("are described for the user, except aborts and errors already shown", () => {
    expect(describeUnhandled(new Error("disk full"))).toBe("Something went wrong: disk full");
    expect(describeUnhandled(new DOMException("stop", "AbortError"))).toBeNull();
    expect(describeUnhandled(new ApiError(500, "internal_error", "x"))).toBeNull();
  });
});
