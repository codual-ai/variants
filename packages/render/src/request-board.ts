/**
 * How long a host app's ask for its next render is held before it is answered with nothing new, so it asks again;
 * well under the 60 s an iOS request waits by default.
 */
const HOLD_MS = 25_000;

/** What the board needs of a response: to answer it once, and to hear when its host went away. */
export interface HeldResponse {
  writeHead(status: number, headers?: Readonly<Record<string, string>>): { end(body?: string): unknown };
  on(event: "close", listener: () => void): unknown;
}

// Each ask goes to the same address, so no answer may be kept and given again.
const NOT_KEPT = { "cache-control": "no-store" };

interface Waiting {
  /** The render the host already shows; an ask is answered once a different one is published. */
  after: string;
  answer: () => void;
}

/**
 * The render request a host app shows next, for hosts that ask for their work. A host asks with the render it shows
 * as `after`: the ask is answered at once when a different request is published, else held until one is, or for
 * `holdMs`, then answered with nothing (204). So a host asks once per render, not many times a second.
 */
export function createRequestBoard(holdMs = HOLD_MS) {
  let published: { json: string; renderId: string | undefined } | undefined;
  const waiting = new Set<Waiting>();
  const isNewFor = (after: string) => published !== undefined && published.renderId !== after;

  const sendPublished = (response: HeldResponse) => {
    if (published === undefined) response.writeHead(204, NOT_KEPT).end();
    else response.writeHead(200, { ...NOT_KEPT, "content-type": "application/json" }).end(published.json);
  };

  return {
    /** Sets the request hosts are given; undefined clears it, and a host's ask is held until the next. */
    publish(request: Readonly<Record<string, string>> | undefined) {
      published =
        request === undefined ? undefined : { json: JSON.stringify(request), renderId: request.renderId };
      for (const wait of [...waiting]) if (isNewFor(wait.after)) wait.answer();
    },
    /** Answers a host's ask now when there's a request it doesn't show, else once there is, or after `holdMs`. */
    ask(after: string, response: HeldResponse) {
      if (isNewFor(after)) return sendPublished(response);
      const done = () => {
        clearTimeout(timeout);
        waiting.delete(wait);
      };
      const wait: Waiting = {
        after,
        answer: () => {
          done();
          sendPublished(response);
        },
      };
      const timeout = setTimeout(() => {
        done();
        response.writeHead(204, NOT_KEPT).end();
      }, holdMs);
      // A host that went away, or a server closing its connections, needs no answer.
      response.on("close", done);
      waiting.add(wait);
    },
  };
}
