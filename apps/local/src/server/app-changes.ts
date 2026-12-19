import { setTimeout as wait } from "node:timers/promises";

const CHECK_EVERY_MS = 2_000;

interface AppChangesOptions {
  /** What the app's files are now, as a name that changes whenever one of them does. */
  revision: () => Promise<string>;
  /** The app's files are no longer those waited from. */
  onChange: () => void;
  checkEveryMs?: number | undefined;
}

/** Waits for the app's files to change, for previews only a change in the app can bring back. */
export class AppChanges {
  #waiting: AbortController | undefined;

  constructor(private readonly options: AppChangesOptions) {}

  /** Says once when the files are no longer at `revision`, in place of any wait before it. */
  waitFrom(revision: string) {
    this.stop();
    this.#waiting = new AbortController();
    void this.#check(revision, this.#waiting.signal);
  }

  stop() {
    this.#waiting?.abort();
  }

  async #check(from: string, signal: AbortSignal) {
    const { revision, onChange, checkEveryMs = CHECK_EVERY_MS } = this.options;
    const isStillWaiting = () => wait(checkEveryMs, true, { signal }).catch(() => false);
    while (await isStillWaiting()) {
      // Files can't be read in the middle of a commit, say, so the next check tries again.
      const now = await revision().catch(() => from);
      if (signal.aborted || now === from) continue;
      return onChange();
    }
  }
}
