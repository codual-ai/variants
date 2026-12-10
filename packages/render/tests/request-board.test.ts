import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { createRequestBoard, type HeldResponse } from "../src/request-board.js";

interface Answered {
  status?: number;
  headers?: Readonly<Record<string, string>>;
  body?: string;
}

/** A response that keeps what it was answered with in `answered`, and `close` to say its host went away. */
function fakeResponse() {
  const closed = new EventEmitter();
  const answered: Answered = {};
  const response: HeldResponse = {
    writeHead(status, headers) {
      Object.assign(answered, { status, headers });
      return { end: (body?: string) => Object.assign(answered, { body }) };
    },
    on: (event, listener) => closed.on(event, listener),
  };
  return { response, answered, close: () => closed.emit("close") };
}

describe("the request a host app shows next", () => {
  it("holds an ask until a different render is published, then gives it that render", () => {
    const board = createRequestBoard();
    board.publish({ variant: "compact", renderId: "compact-1" });
    const { response, answered } = fakeResponse();
    board.ask("compact-1", response);
    board.publish({ variant: "compact", renderId: "compact-1" });
    expect(answered.status).toBeUndefined();
    board.publish({ variant: "roomy", renderId: "roomy-1" });
    expect(answered.status).toBe(200);
    expect(answered.headers).toMatchObject({ "cache-control": "no-store" });
    expect(JSON.parse(answered.body ?? "")).toEqual({ variant: "roomy", renderId: "roomy-1" });
  });

  it("keeps holding while the request is cleared, and answers with nothing new after a while", () => {
    vi.useFakeTimers();
    try {
      const board = createRequestBoard(1_000);
      const { response, answered } = fakeResponse();
      board.ask("", response);
      board.publish(undefined);
      vi.advanceTimersByTime(999);
      expect(answered.status).toBeUndefined();
      vi.advanceTimersByTime(1);
      expect(answered.status).toBe(204);
    } finally {
      vi.useRealTimers();
    }
  });

  it("forgets an ask whose host went away", () => {
    const board = createRequestBoard();
    const { response, answered, close } = fakeResponse();
    board.ask("", response);
    close();
    board.publish({ variant: "compact", renderId: "compact-1" });
    expect(answered.status).toBeUndefined();
  });
});
