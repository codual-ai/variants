export interface Teardown {
  /**
   * Records how to stop something that has just started. If stopping has already begun, it is stopped at
   * once and this throws, so a start that was interrupted goes no further.
   */
  add(stop: () => Promise<void>): Promise<void>;
  /** Stops everything recorded, newest first; every stop runs even if one fails, and the first error is thrown. */
  stopAll(): Promise<void>;
}

export function createTeardown(): Teardown {
  const stops: Array<() => Promise<void>> = [];
  let stopping = false;
  return {
    async add(stop) {
      if (!stopping) {
        stops.push(stop);
        return;
      }
      await stop();
      throw new Error("The renderer was stopped while it was starting.");
    },
    async stopAll() {
      stopping = true;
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
