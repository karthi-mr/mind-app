/**
 * Debounced autosave with optimistic locking. Framework-free so it can be unit tested.
 *
 * - Changes are saved AUTOSAVE_DELAY ms after the last edit; one request at a time.
 * - 409 → with `onConflict` (live editing), merge with the server's copy and try again;
 *   otherwise, or if merging fails, "conflict": stops until the user picks reload or keep-mine.
 * - Network/5xx → "offline": retries with backoff (and immediately via retryNow()).
 * - Other 4xx (e.g. validation) → "error": stops; the edit stays local and unsaved.
 */
import { ApiError } from "@/api/client";
import type { SheetContent } from "@/types/sheet";

export const AUTOSAVE_DELAY = 1500;
const MAX_BACKOFF = 30_000;

export type SaveStatus = "idle" | "pending" | "saving" | "saved" | "offline" | "conflict" | "error";

export interface Snapshot {
  content: SheetContent;
  revision: number;
  changeId: number;
}

export interface SaveDeps {
  snapshot: () => Snapshot | null;
  save: (content: SheetContent, revision: number) => Promise<{ revision: number }>;
  onSaved: (revision: number, content: SheetContent) => void;
  onStatus: (status: SaveStatus, error?: string) => void;
  /** Bring in the server's newer copy (merging our edits); true to try saving again. */
  onConflict?: () => Promise<boolean>;
  delay?: number;
}

/** Merge-and-retry rounds before giving up and asking the user. */
const MAX_MERGES = 3;

export class SaveController {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running: Promise<void> | null = null;
  private rerun = false;
  private failures = 0;
  private savedChangeId: number;
  private status: SaveStatus = "idle";
  private disposed = false;
  private merges = 0;

  constructor(
    private readonly deps: SaveDeps,
    initialChangeId = 0,
  ) {
    this.savedChangeId = initialChangeId;
  }

  get currentStatus(): SaveStatus {
    return this.status;
  }

  hasUnsavedChanges(): boolean {
    const snap = this.deps.snapshot();
    return !!snap && snap.changeId !== this.savedChangeId;
  }

  /** Call after every content change. */
  notifyChange(): void {
    if (this.status === "conflict" || this.status === "error") return;
    if (this.status !== "offline") this.setStatus("pending");
    this.schedule(this.deps.delay ?? AUTOSAVE_DELAY);
  }

  /** Save now (e.g. when leaving the page or coming back online). */
  flush(): Promise<void> {
    this.clearTimer();
    return this.run();
  }

  /**
   * Save now and wait for any save already running, e.g. before switching sheets.
   * Resolves true when nothing is left unsaved (false when offline or in conflict).
   */
  async settle(): Promise<boolean> {
    this.clearTimer();
    await this.run();
    return !this.hasUnsavedChanges();
  }

  retryNow(): void {
    if (this.status === "offline") void this.flush();
  }

  /** After a reload from the server: everything up to `changeId` is in sync. */
  markSynced(changeId: number): void {
    this.clearTimer();
    this.savedChangeId = changeId;
    this.failures = 0;
    this.setStatus("saved");
  }

  /** "Keep mine": the store now carries the server's latest revision; push our content. */
  resolveConflictKeepMine(): Promise<void> {
    this.setStatus("pending");
    return this.flush();
  }

  /**
   * Run `task` (e.g. merging someone else's save) with no save running at the same time.
   * Saves asked for meanwhile run once it's done.
   */
  async exclusive<T>(task: () => Promise<T>): Promise<T> {
    while (this.running) await this.running;
    let result: T | undefined;
    this.running = (async () => {
      result = await task();
    })().finally(() => {
      this.running = null;
      if (this.rerun && !this.disposed) {
        this.rerun = false;
        void this.run();
      }
    });
    await this.running;
    return result as T;
  }

  /** Use a different delay from now on (shorter while others have the map open). */
  setDelay(ms: number): void {
    this.deps.delay = ms;
  }

  dispose(): void {
    this.disposed = true;
    this.clearTimer();
  }

  private schedule(ms: number): void {
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.run();
    }, ms);
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private setStatus(status: SaveStatus, error?: string): void {
    this.status = status;
    if (!this.disposed) this.deps.onStatus(status, error);
  }

  /** One save pass at a time; a call during a save asks for another pass and waits for it. */
  private run(): Promise<void> {
    if (this.running) {
      this.rerun = true;
      return this.running;
    }
    this.running = this.loop().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async loop(): Promise<void> {
    do {
      this.rerun = false;
      await this.once();
    } while (
      this.rerun &&
      !this.disposed &&
      (this.status === "pending" || this.status === "saved")
    );
  }

  private async once(): Promise<void> {
    const snap = this.deps.snapshot();
    if (!snap || snap.changeId === this.savedChangeId) {
      if (this.status === "pending") this.setStatus("saved");
      return;
    }
    if (this.status !== "offline") this.setStatus("saving");
    try {
      const { revision } = await this.deps.save(snap.content, snap.revision);
      this.savedChangeId = snap.changeId;
      this.failures = 0;
      this.merges = 0;
      this.deps.onSaved(revision, snap.content);
      this.setStatus(this.hasUnsavedChanges() ? "pending" : "saved");
      if (this.hasUnsavedChanges()) this.rerun = true;
    } catch (err) {
      if (
        err instanceof ApiError &&
        err.status === 409 &&
        this.deps.onConflict &&
        this.merges < MAX_MERGES
      ) {
        this.merges += 1;
        try {
          if (await this.deps.onConflict()) {
            this.setStatus("pending");
            this.rerun = true;
            return;
          }
        } catch {
          // fall through to the usual conflict handling
        }
      }
      this.handleError(err);
    }
  }

  private handleError(err: unknown): void {
    this.rerun = false;
    if (err instanceof ApiError && err.status === 409) {
      this.setStatus("conflict");
    } else if (
      err instanceof ApiError &&
      err.status >= 400 &&
      err.status < 500 &&
      err.status !== 408 &&
      err.status !== 429
    ) {
      this.setStatus("error", err.message);
    } else {
      this.failures += 1;
      this.setStatus("offline");
      this.schedule(Math.min(MAX_BACKOFF, 2000 * 2 ** (this.failures - 1)));
    }
  }
}
