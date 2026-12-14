import { API, type Snapshot, snapshotSchema } from "../api.js";
import { cookieName, origin } from "../server/security.js";
import type { WorkspaceSession } from "../session-file.js";

const EVENT_END = "\n\n";
const DATA_PREFIX = "data: ";
const SIGNED_OUT = 401;
const EVENT_STREAM = "text/event-stream";

/** A signed-in connection to a running workspace's local API, as the page has: its snapshots and its actions. */
export interface WorkspaceConnection {
  /** The page's address, without the token; the browser that opened it is signed in already. */
  readonly page: string;
  /** The first snapshot from now on that `matches`. */
  next(matches: (snapshot: Snapshot) => boolean): Promise<Snapshot>;
  /**
   * Every snapshot from now on, as the page gets them, with no time limit between them; ends when the workspace
   * stops or the connection closes. It reads the same stream as `next`, so use one or the other at a time.
   */
  snapshots(): AsyncIterable<Snapshot>;
  /** Posts an action and returns what it answers once done; throws with the workspace's reason when it refuses. */
  post(pathname: string, body: unknown): Promise<unknown>;
  /** Posts an action and returns its answer as it came, refused or not; throws only when it can't be sent. */
  request(pathname: string, body: unknown): Promise<{ status: number; body: string }>;
  /** Reads a file the workspace serves, such as a preview's picture; throws when it can't. */
  get(pathname: string): Promise<Uint8Array>;
  close(): Promise<void>;
}

/**
 * Connects to the workspace on 127.0.0.1 with the session's token. Connecting, each wait for a snapshot and each
 * post or get give up after `timeoutMs` on their own. Undefined when no workspace answers for that session: it
 * stopped, or something else now has its port.
 */
export async function connectWorkspace(
  session: WorkspaceSession,
  timeoutMs: number,
): Promise<WorkspaceConnection | undefined> {
  const page = origin(session.port);
  const headers = { cookie: `${cookieName(session.port)}=${session.token}`, origin: page };
  /** The address of one of the workspace's paths; never another server's, since it carries the session's cookie. */
  const urlOf = (pathname: string) => {
    const url = new URL(pathname, page);
    if (!pathname.startsWith("/") || url.origin !== page)
      throw new Error(`${pathname} isn't a workspace path.`);
    return url;
  };

  const stream = new AbortController();
  // Never followed: a redirect would carry the request off 127.0.0.1.
  const events = await withTimeout(stream, timeoutMs, () =>
    fetch(urlOf(API.events), { headers, signal: stream.signal, redirect: "error" }),
  ).catch(() => undefined);
  if (events === undefined || events.status === SIGNED_OUT) return undefined;
  if (!events.ok || events.body === null) throw new Error(await events.text());
  // Something else has the port now.
  if (!isEventStream(events)) {
    await events.body.cancel();
    return undefined;
  }
  const read = snapshotsOf(events.body);

  const send = (pathname: string, init: RequestInit) =>
    fetch(urlOf(pathname), {
      ...init,
      headers: { ...headers, ...init.headers },
      signal: AbortSignal.timeout(timeoutMs),
      redirect: "error",
    });
  const postJson = (pathname: string, body: unknown) =>
    send(pathname, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  const ok = async (response: Response) => {
    if (!response.ok) throw new Error(await response.text());
    return response;
  };

  return {
    page,
    // A wait that times out ends the stream, since its read can't be taken back.
    next: (matches) =>
      withTimeout(stream, timeoutMs, async () => {
        for await (const snapshot of read) if (matches(snapshot)) return snapshot;
        throw new Error("Codual stopped.");
      }),
    async *snapshots() {
      try {
        for await (const snapshot of read) {
          if (stream.signal.aborted) return;
          yield snapshot;
        }
      } catch (error) {
        if (!isStreamEnd(error)) throw error;
      }
    },
    post: async (pathname, body) => (await ok(await postJson(pathname, body))).json(),
    request: async (pathname, body) => {
      const response = await postJson(pathname, body);
      return { status: response.status, body: await response.text() };
    },
    get: async (pathname) => new Uint8Array(await (await ok(await send(pathname, {}))).arrayBuffer()),
    async close() {
      stream.abort();
    },
  };
}

const isEventStream = (response: Response) =>
  response.headers.get("content-type")?.startsWith(EVENT_STREAM) ?? false;

/** Whether reading failed because the stream ended: the connection closed it, or the workspace stopped and cut it. */
const isStreamEnd = (error: unknown) =>
  error instanceof TypeError || (error instanceof DOMException && error.name === "AbortError");

/** Runs `work`, aborting `controller` and failing with a TimeoutError when it takes longer than `timeoutMs`. */
async function withTimeout<T>(
  controller: AbortController,
  timeoutMs: number,
  work: () => Promise<T>,
): Promise<T> {
  const timer = setTimeout(() => controller.abort(new DOMException("Timed out.", "TimeoutError")), timeoutMs);
  try {
    return await work();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The snapshots an event stream sends, until it ends. One reader over the stream, so each snapshot is read once
 * however many loops take turns reading it; leaving a loop early leaves the stream open for the next.
 */
function snapshotsOf(body: ReadableStream<Uint8Array>): AsyncIterable<Snapshot> {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  let buffered = "";
  const nextSnapshot = async (): Promise<IteratorResult<Snapshot>> => {
    for (;;) {
      const end = buffered.indexOf(EVENT_END);
      if (end !== -1) {
        const event = buffered.slice(0, end);
        buffered = buffered.slice(end + EVENT_END.length);
        // Other events, such as the server's keep-alive comments, aren't snapshots.
        if (!event.startsWith(DATA_PREFIX)) continue;
        return { done: false, value: snapshotSchema.parse(JSON.parse(event.slice(DATA_PREFIX.length))) };
      }
      const { value, done } = await reader.read();
      if (done) return { done: true, value: undefined };
      buffered += value;
    }
  };
  return { [Symbol.asyncIterator]: () => ({ next: nextSnapshot }) };
}
