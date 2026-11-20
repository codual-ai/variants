import { describe, expect, it } from "vitest";
import { createQueue } from "../src/queue.js";
import { createTeardown } from "../src/teardown.js";

async function collect<T>(stream: AsyncIterable<T>) {
  const all: T[] = [];
  for await (const item of stream) all.push(item);
  return all;
}

describe("createQueue", () => {
  it("runs two streams one after the other, never interleaved", async () => {
    const inTurn = createQueue();
    const events: string[] = [];
    async function* work(name: string) {
      for (const step of [1, 2]) {
        events.push(`${name}${step}`);
        await new Promise((resolve) => setTimeout(resolve, 5));
        yield step;
      }
    }
    await Promise.all([collect(inTurn(() => work("a"))), collect(inTurn(() => work("b")))]);
    expect(events).toEqual(["a1", "a2", "b1", "b2"]);
  });

  it("frees its turn when a stream fails or is abandoned", async () => {
    const inTurn = createQueue();
    async function* fails(): AsyncGenerator<number> {
      yield 1;
      throw new Error("broken job");
    }
    await expect(collect(inTurn(fails))).rejects.toThrow("broken job");
    for await (const _ of inTurn(async function* () {
      yield* [1, 2, 3];
    })) {
      break;
    }
    expect(
      await collect(
        inTurn(async function* () {
          yield "next";
        }),
      ),
    ).toEqual(["next"]);
  });
});

describe("createTeardown", () => {
  it("stops everything newest first and still stops the rest when one fails", async () => {
    const teardown = createTeardown();
    const stopped: string[] = [];
    await teardown.add(async () => {
      stopped.push("lock");
    });
    await teardown.add(async () => {
      throw new Error("Metro was already gone");
    });
    await teardown.add(async () => {
      stopped.push("simulator");
    });
    await expect(teardown.stopAll()).rejects.toThrow("Metro was already gone");
    expect(stopped).toEqual(["simulator", "lock"]);
  });

  it("stops what finishes starting after a stop began, and ends the start", async () => {
    const teardown = createTeardown();
    await teardown.stopAll();
    const stopped: string[] = [];
    await expect(
      teardown.add(async () => {
        stopped.push("metro");
      }),
    ).rejects.toThrow(/stopped while it was starting/);
    expect(stopped).toEqual(["metro"]);
  });
});
