export interface Teardown {
  /** Aborted once stopping begins, so a start that is waiting (on the host lock, say) gives up. */
  readonly signal: AbortSignal;
  /**
   * Records how to stop something that has just started. If stopping has already begun, it is stopped at
   * once and this throws, so a start that was interrupted goes no further.
   */
  add(stop: () => Promise<void>): Promise<void>;
  /** Begins stopping without stopping anything yet: a waiting start gives up, and what a start adds is stopped at once. */
  interrupt(): void;
  /** Stops everything recorded, newest first; every stop runs even if one fails, and the first error is thrown. */
  stopAll(): Promise<void>;
}

export function createTeardown(): Teardown {
  const stops: Array<() => Promise<void>> = [];
  const stopped = new AbortController();
  let stopping = false;
  const interrupt = () => {
    stopping = true;
    stopped.abort(new Error("The renderer was stopped while it was starting."));
  };
  return {
    signal: stopped.signal,
    async add(stop) {
      if (!stopping) {
        stops.push(stop);
        return;
      }
      await stop();
      throw new Error("The renderer was stopped while it was starting.");
    },
    interrupt,
    async stopAll() {
      interrupt();
      let firstError: unknown;
      for (let stop = stops.pop(); stop !== undefined; stop = stops.pop()) {
        try {
          await stop();
        } catch (error) {
          firstError ??= error;
        }
      }
      if (firstError !== undefined) throw firstError;
    },
  };
}
