/**
 * Catches render errors. Full page by default; with `area` it shows a small panel with
 * "Try again" so one broken part (a view, the inspector) doesn't take the editor down.
 */
import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
  /** Shown instead of the full-page message (for a small part of the page). */
  fallback?: ReactNode;
  /** Name of the part this guards, e.g. "inspector": shows a compact, retryable panel. */
  area?: string;
  /** When any of these change, a caught error is cleared (e.g. switching sheet or view). */
  resetKeys?: unknown[];
}

interface State {
  error: Error | null;
  keys: unknown[] | undefined;
}

/** A lazily loaded chunk that no longer exists: the app was updated since this page loaded. */
export function isStaleBuildError(error: Error): boolean {
  return (
    error.name === "ChunkLoadError" ||
    /dynamically imported module|Importing a module script failed|Failed to fetch dynamically/i.test(
      error.message,
    )
  );
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, keys: this.props.resetKeys };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    const changed =
      props.resetKeys !== undefined &&
      (state.keys === undefined ||
        props.resetKeys.length !== state.keys.length ||
        props.resetKeys.some((k, i) => !Object.is(k, state.keys?.[i])));
    if (!changed) return null;
    return { keys: props.resetKeys, error: null };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(
      `Unhandled UI error${this.props.area ? ` in ${this.props.area}` : ""}`,
      error,
      info.componentStack,
    );
  }

  private retry = () => this.setState({ error: null });

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (this.props.fallback !== undefined) return this.props.fallback;
    const stale = isStaleBuildError(error);
    const message = stale
      ? "MindForge was updated since this page opened. Reload to get the new version."
      : error.message || "An unexpected error occurred.";
    if (this.props.area) {
      return (
        <div
          role="alert"
          className="m-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100"
        >
          <p className="font-medium">The {this.props.area} hit a problem.</p>
          <p className="mt-1 opacity-80">{message} Your map is safe: edits are still saved.</p>
          <button
            type="button"
            className="btn-ghost mt-2 px-2 py-1 text-sm"
            onClick={stale ? () => window.location.reload() : this.retry}
          >
            {stale ? "Reload" : "Try again"}
          </button>
        </div>
      );
    }
    return (
      <div role="alert" className="mx-auto mt-24 max-w-md p-6 text-center">
        <h1 className="text-lg font-semibold">
          {stale ? "A new version is available" : "Something went wrong"}
        </h1>
        <p className="mt-2 text-sm text-slate-500">{message}</p>
        <button className="btn-primary mt-4" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    );
  }
}
