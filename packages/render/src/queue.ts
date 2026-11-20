/** Runs streams of work one at a time, in the order they start being read. */
export function createQueue() {
  let tail: Promise<void> = Promise.resolve();
  return async function* inTurn<T>(work: () => AsyncGenerator<T>): AsyncGenerator<T> {
    const previous = tail;
    let release = () => {};
    tail = new Promise((resolve) => {
      release = resolve;
    });
    try {
      await previous;
      yield* work();
    } finally {
      release();
    }
  };
}
