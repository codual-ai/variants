/** The render a host app is asked to show: a design, and the id its "rendered" signal will carry. */
export interface RenderRequest {
  /** The design's built library, for the app to load. */
  library: string;
  renderId: string;
}

/** What answering a host's ask needs of a response: to answer it once, and to hear when its host went away. */
export interface AskResponse {
  writeHead(status: number, headers?: Readonly<Record<string, string>>): { end(body?: string): unknown };
  on(event: "close", listener: () => void): unknown;
}

/**
 * The render a host app shows next. A host asks with the render it already shows: the ask is answered at once
 * when there's a different one, else held until one is set, or for a while, then answered with nothing new. So a
 * host asks once per render, not many times a second.
 */
export interface NextRender {
  /** Sets the render hosts are given, answering every ask held for a different one; undefined clears it. */
  set(request: RenderRequest | undefined): void;
  /** Answers a host showing `shownRenderId` (empty for none) now if there's a different render, else later. */
  ask(shownRenderId: string, response: AskResponse): void;
}

/** How long an ask is held before it is answered with nothing new; well under the 60 s an iOS request waits. */
const HOLD_MS = 25_000;

// Every ask goes to the same address, so no answer may be cached and given again.
const NOT_CACHED = { "cache-control": "no-store" };

/** An ask held until there's a render other than the one its host shows. */
interface HeldAsk {
  shownRenderId: string;
  timeout: NodeJS.Timeout;
}

export function createNextRender(holdMs = HOLD_MS): NextRender {
  let next: RenderRequest | undefined;
  const held = new Map<AskResponse, HeldAsk>();

  const release = (response: AskResponse) => {
    clearTimeout(held.get(response)?.timeout);
    held.delete(response);
  };

  const hold = (shownRenderId: string, response: AskResponse) => {
    const timeout = setTimeout(() => {
      release(response);
      answerNothingNew(response);
    }, holdMs);
    held.set(response, { shownRenderId, timeout });
    // A host that went away, or a server closing its connections, needs no answer.
    response.on("close", () => release(response));
  };

  return {
    set(request) {
      next = request;
      if (next === undefined) return;
      for (const [response, { shownRenderId }] of [...held]) {
        if (shownRenderId === next.renderId) continue;
        release(response);
        answerWith(response, next);
      }
    },
    ask(shownRenderId, response) {
      if (next !== undefined && next.renderId !== shownRenderId) answerWith(response, next);
      else hold(shownRenderId, response);
    },
  };
}

function answerWith(response: AskResponse, request: RenderRequest) {
  response.writeHead(200, { ...NOT_CACHED, "content-type": "application/json" }).end(JSON.stringify(request));
}

function answerNothingNew(response: AskResponse) {
  response.writeHead(204, NOT_CACHED).end();
}
