import { API, type Snapshot, snapshotSchema } from "../api.js";
import { cookieName, origin } from "../server/security.js";
import type { WorkspaceSession } from "../session-file.js";

const EVENT_END = "\n\n";
const DATA_PREFIX = "data: ";
const SIGNED_OUT = 401;

/** A signed-in connection to a running workspace's local API, as the page has: its snapshots and its actions. */
export interface WorkspaceConnection {
  /** The page's address, without the token; the browser that opened it is signed in already. */
  readonly page: string;
  /** The first snapshot from now on that `matches`. */
  next(matches: (snapshot: Snapshot) => boolean): Promise<Snapshot>;
  /** Posts an action and returns what it answers once done; throws with the workspace's reason when it refuses. */
  post(pathname: string, body: unknown): Promise<unknown>;
  close(): Promise<void>;
}

/**
 * Connects to the workspace on 127.0.0.1 with the session's token. Connecting, each wait for a snapshot and each
 * post give up after `timeoutMs` on their own. Undefined when no workspace answers for that session: it stopped,
 * or another server now has its port.
 */
export async function connectWorkspace(
  session: WorkspaceSession,
  timeoutMs: number,
): Promise<WorkspaceConnection | undefined> {
  const page = origin(session.port);
  const headers = { cookie: `${cookieName(session.port)}=${session.token}`, origin: page };
  const stream = new AbortController();
  // Never followed: a redirect would carry the request off 127.0.0.1.
  const events = await withTimeout(stream, timeoutMs, () =>
    fetch(`${page}${API.events}`, { headers, signal: stream.signal, redirect: "error" }),
  ).catch(() => undefined);
  if (events === undefined || events.status === SIGNED_OUT) return undefined;
  if (!events.ok || events.body === null) throw new Error(await events.text());
  const reader = events.body.pipeThrough(new TextDecoderStream()).getReader();
  const read = snapshotReader(reader);
  return {
    page,
    // A wait that times out ends the stream, since its read can't be taken back.
    next: (matches) => withTimeout(stream, timeoutMs, () => read(matches)),
    async post(pathname, body) {
      const response = await fetch(`${page}${pathname}`, {
        method: "POST",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
        redirect: "error",
      });
      if (!response.ok) throw new Error(await response.text());
      return response.json();
    },
    close: () => reader.cancel(),
  };
}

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

function snapshotReader(reader: ReadableStreamDefaultReader<string>) {
  let buffered = "";
  return async (matches: (snapshot: Snapshot) => boolean): Promise<Snapshot> => {
    for (;;) {
      const end = buffered.indexOf(EVENT_END);
      if (end !== -1) {
        const event = buffered.slice(0, end);
        buffered = buffered.slice(end + EVENT_END.length);
        if (!event.startsWith(DATA_PREFIX)) continue;
        const snapshot = snapshotSchema.parse(JSON.parse(event.slice(DATA_PREFIX.length)));
        if (matches(snapshot)) return snapshot;
        continue;
      }
      const { value, done } = await reader.read();
      if (done) throw new Error("Variance stopped.");
      buffered += value;
    }
  };
}
