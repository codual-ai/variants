import { createServer, type IncomingMessage } from "node:http";
import { z } from "zod";
import { createNextRender, type RenderRequest } from "./next-render.js";
import { type ReportedElement, readElements } from "./screen-elements.js";

const MAX_BODY_BYTES = 256 * 1024;
/** Where a host app asks for its next render. */
const REQUEST_PATH = "/request";
const MAX_MESSAGE_CHARS = 2_000;
// biome-ignore lint/suspicious/noControlCharactersInRegex: Metro's messages carry terminal color codes.
const TERMINAL_COLORS = /\u001b\[[0-9;]*m/g;

/** What the harness app reports after each commit of a render, or when it fails. */
const signalSchema = z.discriminatedUnion("status", [
  z.strictObject({
    renderId: z.string().min(1).max(200),
    status: z.literal("rendered"),
    /** What's on screen, from hosts that can tell; read leniently by `readElements`. */
    elements: z.unknown().optional(),
  }),
  z.strictObject({ renderId: z.string().min(1).max(200), status: z.literal("error"), message: z.string() }),
  // Metro couldn't build new code, so the app still shows `renderId`, the render before it.
  z.strictObject({
    renderId: z.string().min(1).max(200),
    status: z.literal("compile-error"),
    message: z.string(),
  }),
]);

type Signal = z.infer<typeof signalSchema>;

/** Waits for the harness app's "rendered" signal for one render at a time. */
export interface SignalServer {
  /** Where the harness app posts its signals. */
  readonly url: string;
  /**
   * Where a host app that asks for its work reads the request `publish` set, as JSON. It asks with the render it
   * shows, as `?after=<renderId>`, and the answer waits until there's a different one (see `NextRender`).
   */
  readonly requestUrl: string;
  /** Sets what a GET of `requestUrl` returns, for host apps that ask for the render to show; undefined clears it. */
  publish(request: RenderRequest | undefined): void;
  /**
   * Starts waiting for `renderId`, before its files are written so no signal is missed. `rendered` resolves
   * with the elements on screen when the app reports it rendered, and rejects when it reports it failed or Metro couldn't compile it. If
   * none of these comes within `timeoutMs`, it rejects with the last other error the app reported.
   */
  expect(renderId: string, timeoutMs: number): Expectation;
  close(): Promise<void>;
}

export interface Expectation {
  rendered: Promise<ReportedElement[]>;
  /** Stops waiting, for when the render never started. */
  cancel(): void;
}

interface Pending {
  renderId: string;
  /** The render the app last reported on when this wait began: what it shows until this one arrives. */
  previous: string | undefined;
  resolve: (elements: ReportedElement[]) => void;
  reject: (error: Error) => void;
  lastError: string | undefined;
}

export interface SignalServerOptions {
  /** How long a host app's ask for its next render is held before it's answered with nothing new. */
  holdMs?: number;
}

export async function startSignalServer({ holdMs }: SignalServerOptions = {}): Promise<SignalServer> {
  let pending: Pending | undefined;
  // The render the app shows now, as far as the host knows: moved on only by a render's own outcome, so a
  // late signal from an old render can never change it.
  let shown: string | undefined;
  const nextRender = createNextRender(holdMs);

  const receive = (signal: Signal) => {
    if (pending === undefined) return;
    if (signal.status === "rendered") {
      if (signal.renderId !== pending.renderId) return;
      shown = pending.renderId;
      pending.resolve(readElements(signal.elements));
      return;
    }
    const message = signal.message.replace(TERMINAL_COLORS, "").slice(0, MAX_MESSAGE_CHARS);
    if (signal.renderId === pending.renderId) shown = pending.renderId;
    if (failsThisRender(signal, pending)) pending.reject(new Error(message));
    // An error from an older render is only worth reporting if this one never arrives.
    else pending.lastError = message;
  };

  const server = createServer((request, response) => {
    if (request.method === "GET") {
      const asked = URL.parse(request.url ?? "/", "http://127.0.0.1");
      if (asked === null) response.writeHead(400).end();
      else if (asked.pathname !== REQUEST_PATH) response.writeHead(404).end();
      else nextRender.ask(asked.searchParams.get("after") ?? "", response);
      return;
    }
    readBody(request)
      .then((body) => {
        const signal = signalSchema.safeParse(JSON.parse(body));
        response.writeHead(signal.success ? 204 : 400).end();
        if (signal.success) receive(signal.data);
      })
      .catch(() => response.writeHead(400).end());
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("The signal server has no port.");

  const expect = (renderId: string, timeoutMs: number): Expectation => {
    if (pending !== undefined) throw new Error("A render is already waiting for its signal.");
    let cancel = () => {};
    const rendered = new Promise<ReportedElement[]>((resolve, reject) => {
      const settle = () => {
        clearTimeout(deadline);
        if (pending === waiting) pending = undefined;
      };
      const waiting: Pending = {
        renderId,
        resolve: (elements) => {
          settle();
          resolve(elements);
        },
        reject: (error) => {
          settle();
          reject(error);
        },
        previous: shown,
        lastError: undefined,
      };
      const deadline = setTimeout(() => {
        const seconds = Math.round(timeoutMs / 1000);
        const reason = waiting.lastError ?? `no "rendered" signal within ${seconds} s`;
        waiting.reject(new Error(`The screen didn't render: ${reason}.`));
      }, timeoutMs);
      pending = waiting;
      cancel = settle;
    });
    // A failure can arrive while the caller is still writing files, before it awaits; that isn't unhandled.
    rendered.catch(() => {});
    return { rendered, cancel };
  };

  return {
    url: `http://127.0.0.1:${address.port}/signal`,
    requestUrl: `http://127.0.0.1:${address.port}${REQUEST_PATH}`,
    publish: (request) => nextRender.set(request),
    expect,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        // The app's fetches keep connections open, which would hold close() forever.
        server.closeAllConnections();
      }),
  };
}

/**
 * A render fails on its own error, or on a compile error sent while the app still showed the render before
 * it: the code just written didn't build. A compile error from any older render is stale.
 */
function failsThisRender(signal: Exclude<Signal, { status: "rendered" }>, pending: Pending): boolean {
  if (signal.renderId === pending.renderId) return true;
  return signal.status === "compile-error" && signal.renderId === pending.previous;
}

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = "";
    request.setEncoding("utf8");
    request.on("data", (chunk: string) => {
      body += chunk;
      if (body.length > MAX_BODY_BYTES) request.destroy(new Error("The signal is too large."));
    });
    request.on("end", () => resolve(body));
    request.on("error", reject);
  });
}
