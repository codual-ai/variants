import {
  type FailedPreview,
  isOutOfTries,
  nextRetry,
  RETRY_WAIT_MS,
  type RetryRecord,
  type SimulatorBeforeTry,
} from "./preview-retries.js";

export interface AutoRetriesOptions<T extends FailedPreview> {
  /** The open screen's failed previews, newest first. */
  failedPreviews: () => readonly T[];
  /** Lines the preview up again, behind every other, calling `noteTry` as it starts; settles once done or dropped. */
  redraw: (preview: T, simulator: SimulatorBeforeTry) => Promise<void>;
  /** Told whatever went wrong while retrying. */
  fail: (error: unknown) => void;
}

type State =
  | { kind: "idle" }
  | { kind: "waiting"; timer: ReturnType<typeof setTimeout> }
  | { kind: "retrying" }
  | { kind: "closed" };

/**
 * Draws failed previews again by themselves, one at a time, as `nextRetry` decides: whenever `retryNext` is called
 * (a preview drew or failed, the screen opened, Codual started), after each retry, and once the next is due.
 */
export class AutoRetries<T extends FailedPreview> {
  readonly #records = new Map<string, RetryRecord>();
  #state: State = { kind: "idle" };

  constructor(
    private readonly options: AutoRetriesOptions<T>,
    private readonly waitMs = RETRY_WAIT_MS,
  ) {}

  /** Notes that the preview under `key` failed now, so its next try waits. */
  noteFailure(key: string) {
    this.#records.set(key, { tries: this.#records.get(key)?.tries ?? 0, failedAt: Date.now() });
  }

  /**
   * Counts an automatic try of the preview under `key` as it starts drawing; one dropped from line before that, as
   * its screen closed, never uses one up.
   */
  noteTry(key: string) {
    const record = this.#records.get(key);
    this.#records.set(key, { tries: (record?.tries ?? 0) + 1, failedAt: record?.failedAt ?? 0 });
  }

  /** Whether the preview under `key` has had every automatic try. */
  isOutOfTries(key: string): boolean {
    return isOutOfTries(this.#records.get(key));
  }

  /** Gives the preview under `key` a fresh set of automatic tries, as Load again does. */
  forget(key: string) {
    this.#records.delete(key);
  }

  /** Retries the next failed preview that is due, or looks again once one is; while one is retried, after it. */
  retryNext() {
    if (this.#state.kind === "retrying" || this.#state.kind === "closed") return;
    if (this.#state.kind === "waiting") clearTimeout(this.#state.timer);
    this.#state = { kind: "idle" };
    const now = Date.now();
    const decision = nextRetry(this.options.failedPreviews(), this.#records, now, this.waitMs);
    if (decision.action === "retry") this.#retry(decision.preview, decision.simulator);
    if (decision.action === "wait") {
      const timer = setTimeout(() => this.retryNext(), decision.until - now);
      timer.unref?.();
      this.#state = { kind: "waiting", timer };
    }
  }

  /** Starts no further retry, and leaves no timer behind. */
  close() {
    if (this.#state.kind === "waiting") clearTimeout(this.#state.timer);
    this.#state = { kind: "closed" };
  }

  #retry(preview: T, simulator: SimulatorBeforeTry) {
    this.#state = { kind: "retrying" };
    void this.options
      .redraw(preview, simulator)
      .catch((error: unknown) => {
        // Counted, so a retry that keeps breaking ends after its last try.
        this.noteTry(preview.key);
        this.options.fail(error);
      })
      .then(() => {
        if (this.#state.kind !== "retrying") return;
        this.#state = { kind: "idle" };
        // Whatever asked while it was retried, and its own failure's wait, are looked at now.
        this.retryNext();
      });
  }
}
