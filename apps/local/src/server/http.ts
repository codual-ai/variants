import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import {
  EXPLORE_COUNT_RULE,
  MAX_REFERENCE_BYTES,
  MAX_REFERENCES,
  resolveInside,
} from "@codual/variants-core";
import { z } from "zod";
import {
  API,
  archiveRequestSchema,
  askIdRequestSchema,
  askRequestSchema,
  findRequestSchema,
  fixedRequestSchema,
  openRequestSchema,
  pickRequestSchema,
  pullRequestRequestSchema,
  REFUSED,
  renameRequestSchema,
  starRequestSchema,
  variantRequestSchema,
} from "../api.js";
import { FindPictures } from "./find-pictures.js";
import { UnusableVariant } from "./screen-state.js";
import {
  BAD_URL,
  cookieName,
  HOST,
  isSessionLink,
  refusalOf,
  requestUrl,
  SESSION_PATH,
  type Session,
} from "./security.js";
import type { Workspace } from "./workspace.js";

const TOKEN_BYTES = 32;
const MAX_BODY_BYTES = 64 * 1024;
// An ask can carry its reference images.
const MAX_ASK_BYTES = MAX_BODY_BYTES + MAX_REFERENCES * Math.ceil(MAX_REFERENCE_BYTES / 3) * 4;
const ASSETS = "/assets/";
const ASSET_NAME = /^[\w.-]+$/;
const CONTENT_TYPES: Readonly<Record<string, string>> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};
// The page loads only its own scripts, styles, fonts and previews, and talks only to this server.
const CONTENT_POLICY =
  "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; connect-src 'self'; " +
  "frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

export interface LocalServer {
  /** The link that signs a browser in to this session. */
  url: string;
  /** The port and token a local client signs in with. */
  session: Session;
  close(): Promise<void>;
}

export interface ServeOptions {
  workspace: Workspace;
  /** The built page: `index.html` and its `assets` folder. */
  clientDir: string;
  /** Where previews are kept. */
  previewsDir: string;
  /** 0 for any free port. */
  port: number;
  /** Where a search's pictures are kept, in memory, for this session; tests widen which addresses it reaches. */
  pictures?: FindPictures;
}

/** Serves the page and its API on 127.0.0.1, to a browser holding this session's token only. */
export async function serveWorkspace(options: ServeOptions): Promise<LocalServer> {
  const session: Session = { port: 0, token: randomBytes(TOKEN_BYTES).toString("base64url") };
  const pictures = options.pictures ?? new FindPictures();
  const http = createServer((request, response) => {
    const url = requestUrl(request);
    const refusal = url === null ? BAD_URL : refusalOf(request, url, session);
    if (url === null || refusal !== undefined) {
      const { status, message } = refusal ?? BAD_URL;
      response.writeHead(status, { "content-type": "text/plain" }).end(message);
      return;
    }
    route(request, url, response, session, options, pictures).catch((error: unknown) => {
      if (error instanceof BodyTooLarge) return send(response, 413, "text/plain", error.message);
      if (error instanceof Refused) return send(response, REFUSED, "text/plain", error.message);
      if (error instanceof z.ZodError) return send(response, 400, "text/plain", problemOf(error));
      if (!response.headersSent) response.writeHead(500, { "content-type": "text/plain" });
      response.end(error instanceof Error ? error.message : String(error));
    });
  });
  session.port = await listen(http, options.port);
  return {
    url: `http://${HOST}:${session.port}${SESSION_PATH}${session.token}`,
    session,
    close: () =>
      new Promise((resolve) => {
        pictures.clear();
        http.close(() => resolve());
        http.closeAllConnections();
      }),
  };
}

/** Why a request was refused: the rule for how many variants an explore makes, or that it can't be read. */
function problemOf({ issues }: z.ZodError): string {
  const isCount = issues.some((issue) => issue.message === EXPLORE_COUNT_RULE);
  return isCount ? EXPLORE_COUNT_RULE : "Codual can't read that request.";
}

async function route(
  request: IncomingMessage,
  url: URL,
  response: ServerResponse,
  session: Session,
  options: ServeOptions,
  pictures: FindPictures,
) {
  const { workspace } = options;
  if (request.method === "GET") {
    if (url.pathname.startsWith(SESSION_PATH)) return signIn(response, url.pathname, session);
    if (url.pathname === "/") return sendFile(response, path.join(options.clientDir, "index.html"));
    if (url.pathname.startsWith(ASSETS))
      return sendNamed(response, options.clientDir, "assets", url.pathname);
    if (url.pathname === API.events) return streamSnapshots(request, response, workspace);
    if (url.pathname.startsWith(API.previews)) {
      const file = url.pathname.slice(API.previews.length);
      if (!workspace.hasPreview(file)) return notFound(response);
      return sendFile(response, resolveInside(options.previewsDir, file));
    }
    if (url.pathname.startsWith(API.references)) {
      const picture = await workspace.savedReference(url.pathname.slice(API.references.length));
      if (picture === undefined) return notFound(response);
      return send(response, 200, `image/${picture.type}`, picture.data);
    }
    if (url.pathname.startsWith(API.findPictures)) {
      const picture = pictures.get(url.pathname.slice(API.findPictures.length));
      if (picture === undefined) return notFound(response);
      return send(response, 200, `image/${picture.type}`, picture.data);
    }
    if (url.pathname === API.diff) {
      const variant = variantRequestSchema.parse({ variant: url.searchParams.get("variant") }).variant;
      const diff = await refusing(workspace.diff(variant));
      return send(response, 200, "text/plain; charset=utf-8", diff);
    }
    if (url.pathname === API.commits) {
      const variant = variantRequestSchema.parse({ variant: url.searchParams.get("variant") }).variant;
      return send(
        response,
        200,
        "application/json",
        JSON.stringify(await refusing(workspace.commits(variant))),
      );
    }
  }
  const act = request.method === "POST" ? ACTIONS.get(url.pathname) : undefined;
  if (act === undefined) return notFound(response);
  // A page that stops waiting, as when the user cancels a search, stops the action's work.
  const left = new AbortController();
  response.on("close", () => left.abort());
  const result = await act(
    workspace,
    await jsonBody(request, url.pathname === API.ask ? MAX_ASK_BYTES : MAX_BODY_BYTES),
    left.signal,
    pictures,
  ).catch((error: unknown) => {
    throw new Refused(error instanceof Error ? error.message : String(error));
  });
  send(response, 202, "application/json", JSON.stringify(result ?? null));
}

/** Searches, steering the agent by the liked finds' words, then saves the pictures, keeping the liked ones'. */
// Not async, so a bad body throws here and answers 400 rather than counting as a refusal.
function findAndSave(workspace: Workspace, body: unknown, signal: AbortSignal, pictures: FindPictures) {
  const { query, more } = findRequestSchema.parse(body);
  const steer =
    more === undefined
      ? undefined
      : { seen: more.seen, liked: more.liked.map(({ title, why }) => ({ title, why })) };
  return workspace.find(query, signal, steer).then((finds) => pictures.save(finds, signal, more?.liked));
}

// Actions answer once they're done or refused (an ask once its run has started); progress reaches the page in
// later snapshots.
const ACTIONS = new Map<
  string,
  (workspace: Workspace, body: unknown, signal: AbortSignal, pictures: FindPictures) => Promise<unknown>
>([
  [API.open, (workspace, body) => workspace.open(openRequestSchema.parse(body).screen)],
  [API.ask, (workspace, body) => workspace.ask(askRequestSchema.parse(body))],
  [API.find, findAndSave],
  [API.clearFinds, async (_workspace, _body, _signal, pictures) => pictures.clear()],
  [
    API.pick,
    async (workspace, body) => {
      const { screen, variant } = pickRequestSchema.parse(body);
      workspace.pick(screen, variant);
    },
  ],
  [API.use, (workspace, body) => workspace.use(variantRequestSchema.parse(body).variant)],
  [API.undoUse, (workspace, body) => workspace.undoUse(variantRequestSchema.parse(body).variant)],
  [
    API.pullRequest,
    (workspace, body) => {
      const { variant, ...options } = pullRequestRequestSchema.parse(body);
      return workspace.createPullRequest(variant, options);
    },
  ],
  [
    API.planPullRequest,
    (workspace, body) => workspace.planPullRequest(variantRequestSchema.parse(body).variant),
  ],
  [API.checkGithub, (workspace) => workspace.checkGithub()],
  [
    API.dismissEmptyAsk,
    async (workspace, body) => workspace.dismissEmptyAsk(askIdRequestSchema.parse(body).ask),
  ],
  [API.stop, (workspace, body) => workspace.stop(askIdRequestSchema.parse(body).ask)],
  [API.startQueue, (workspace, body) => workspace.startQueue(askIdRequestSchema.parse(body).ask)],
  [API.unqueue, (workspace, body) => workspace.unqueue(askIdRequestSchema.parse(body).ask)],
  [API.retryPreview, (workspace, body) => workspace.retryPreview(variantRequestSchema.parse(body).variant)],
  [API.rebuildApp, (workspace) => workspace.rebuildApp()],
  [API.fixDesign, (workspace, body) => workspace.fixDesign(variantRequestSchema.parse(body).variant)],
  [
    API.fixed,
    (workspace, body) => {
      const { aspect, fixed } = fixedRequestSchema.parse(body);
      return workspace.fix(aspect, fixed);
    },
  ],
  [
    API.rename,
    (workspace, body) => {
      const { screen, variant, name } = renameRequestSchema.parse(body);
      return workspace.rename(screen, variant, name);
    },
  ],
  [
    API.star,
    (workspace, body) => {
      const { screen, variant, starred } = starRequestSchema.parse(body);
      return workspace.star(screen, variant, starred);
    },
  ],
  [
    API.archive,
    (workspace, body) => {
      const { screen, rounds, archived } = archiveRequestSchema.parse(body);
      return workspace.archive(screen, rounds, archived);
    },
  ],
]);

function signIn(response: ServerResponse, pathname: string, session: Session) {
  if (!isSessionLink(pathname, session))
    return send(
      response,
      401,
      "text/plain",
      "That link has expired. Open the newest link from your terminal.",
    );
  response
    .writeHead(303, {
      location: "/",
      "set-cookie": `${cookieName(session.port)}=${session.token}; HttpOnly; SameSite=Strict; Path=/`,
    })
    .end();
}

/** Shorter than the five minutes a Node client waits on a quiet stream. */
const KEEP_ALIVE_MS = 60_000;

function streamSnapshots(request: IncomingMessage, response: ServerResponse, workspace: Workspace) {
  response.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" });
  const push = () => response.write(`data: ${JSON.stringify(workspace.snapshot())}\n\n`);
  push();
  const stop = workspace.subscribe(push);
  // A page that opens or reloads sees the branches and pull requests as they are now; it gets a new snapshot if
  // anything changed.
  Promise.all([workspace.forgetDeletedBranches(), workspace.checkGithub()]).catch((error: unknown) => {
    console.error(
      `Codual couldn't refresh this project: ${error instanceof Error ? error.message : String(error)}`,
    );
  });
  // A comment now and then, so a client's quiet stream isn't taken for a dead one.
  const keepAlive = setInterval(() => response.write(":\n\n"), KEEP_ALIVE_MS);
  request.on("close", () => {
    clearInterval(keepAlive);
    stop();
  });
}

/** An action the workspace refused; the snapshot it publishes says why too. */
class Refused extends Error {}

/** A read of a design that isn't there or isn't ready is refused; any other failure is still the server's. */
const refusing = <T>(reading: Promise<T>): Promise<T> =>
  reading.catch((error: unknown) => {
    throw error instanceof UnusableVariant ? new Refused(error.message) : error;
  });

class BodyTooLarge extends Error {
  constructor() {
    super("The request is too large.");
  }
}

async function jsonBody(request: IncomingMessage, maxBytes: number): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    size += buffer.length;
    if (size > maxBytes) throw new BodyTooLarge();
    chunks.push(buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return undefined;
  }
}

function sendNamed(response: ServerResponse, root: string, folder: string, pathname: string) {
  const name = path.posix.basename(pathname);
  if (!ASSET_NAME.test(name) || pathname !== `/${folder}/${name}`) return notFound(response);
  return sendFile(response, resolveInside(root, `${folder}/${name}`));
}

async function sendFile(response: ServerResponse, file: string) {
  const body = await readFile(file).catch(() => undefined);
  if (body === undefined) return notFound(response);
  send(response, 200, CONTENT_TYPES[path.extname(file)] ?? "application/octet-stream", body);
}

function send(response: ServerResponse, status: number, type: string, body: string | Buffer) {
  response
    .writeHead(status, {
      "content-type": type,
      "content-security-policy": CONTENT_POLICY,
      "x-content-type-options": "nosniff",
      "cache-control": "no-store",
    })
    .end(body);
}

const notFound = (response: ServerResponse) => send(response, 404, "text/plain", "Not found.");

/** Listens on `port` (0 for any free one) and returns the port it got. */
function listen(http: Server, port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    http.once("error", reject);
    http.listen(port, HOST, () => {
      const address: AddressInfo | string | null = http.address();
      if (typeof address === "object" && address !== null) resolve(address.port);
      else reject(new Error("The server has no port."));
    });
  });
}
