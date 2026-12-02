import { type FailedPreview, nextRetry, RETRY_WAIT_MS, type RetryRecord } from "./preview-retries.js";

export interface AutoRetriesOptions<T extends FailedPreview> {
  /** The open screen's failed previews, newest first. */
  failedPreviews: () => readonly T[];
  /** Lines the preview up again, behind every other, and settles once it is drawn or failed. */
  redraw: (preview: T) => Promise<void>;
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

  /** Retries the next failed preview that is due, or looks again once one is; while one is retried, after it. */
  retryNext() {
    if (this.#state.kind === "retrying" || this.#state.kind === "closed") return;
    if (this.#state.kind === "waiting") clearTimeout(this.#state.timer);
    this.#state = { kind: "idle" };
    const now = Date.now();
    const decision = nextRetry(this.options.failedPreviews(), this.#records, now, this.waitMs);
    if (decision.action === "retry") this.#retry(decision.preview);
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

  #retry(preview: T) {
    const record = this.#records.get(preview.key);
    this.#records.set(preview.key, { tries: (record?.tries ?? 0) + 1, failedAt: record?.failedAt ?? 0 });
    this.#state = { kind: "retrying" };
    void this.options
      .redraw(preview)
      .catch(this.options.fail)
      .then(() => {
        if (this.#state.kind !== "retrying") return;
        this.#state = { kind: "idle" };
        // Whatever asked while it was retried, and its own failure's wait, are looked at now.
        this.retryNext();
      });
  }
}
