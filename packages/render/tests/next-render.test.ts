import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { type AskResponse, createNextRender } from "../src/next-render.js";

interface Answer {
  status?: number;
  headers?: Readonly<Record<string, string>>;
  body?: string;
}

/** A response that keeps its answer in `answer`, and `close` to say its host went away. */
function fakeResponse() {
  const closed = new EventEmitter();
  const answer: Answer = {};
  const response: AskResponse = {
    writeHead(status, headers) {
      Object.assign(answer, { status, headers });
      return { end: (body?: string) => Object.assign(answer, { body }) };
    },
    on: (event, listener) => closed.on(event, listener),
  };
  return { response, answer, close: () => closed.emit("close") };
}

const COMPACT = { library: "/compact.dylib", renderId: "compact-1" };
const ROOMY = { library: "/roomy.dylib", renderId: "roomy-1" };

describe("the render a host app shows next", () => {
  it("holds an ask until a different render is set, then gives it that render, not to be cached", () => {
    const nextRender = createNextRender();
    nextRender.set(COMPACT);
    const { response, answer } = fakeResponse();
    nextRender.ask("compact-1", response);
    nextRender.set(COMPACT);
    expect(answer.status).toBeUndefined();
    nextRender.set(ROOMY);
    expect(answer).toMatchObject({ status: 200, headers: { "cache-control": "no-store" } });
    expect(JSON.parse(answer.body ?? "")).toEqual(ROOMY);
  });

  it("keeps holding while the render is cleared, and answers with nothing new after a while", () => {
    vi.useFakeTimers();
    try {
      const nextRender = createNextRender(1_000);
      const { response, answer } = fakeResponse();
      nextRender.ask("", response);
      nextRender.set(undefined);
      vi.advanceTimersByTime(999);
      expect(answer.status).toBeUndefined();
      vi.advanceTimersByTime(1);
      expect(answer.status).toBe(204);
    } finally {
      vi.useRealTimers();
    }
  });

  it("forgets an ask whose host went away", () => {
    const nextRender = createNextRender();
    const { response, answer, close } = fakeResponse();
    nextRender.ask("", response);
    close();
    nextRender.set(COMPACT);
    expect(answer.status).toBeUndefined();
  });
});
