import { timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "node:http";

export const HOST = "127.0.0.1";
/** Where the link Variance prints signs the browser in: `/session/<token>`. */
export const SESSION_PATH = "/session/";
const SAFE_METHODS: ReadonlySet<string> = new Set(["GET", "HEAD"]);

export interface Session {
  port: number;
  token: string;
}

/** The cookie holding the session token; named by port, so two Variance windows don't sign each other out. */
export const cookieName = (port: number) => `variance-${port}`;

export const origin = (port: number) => `http://${HOST}:${port}`;

export type Refusal = { status: number; message: string };

export const BAD_URL: Refusal = { status: 400, message: "That address isn't one Codual serves." };

/**
 * Why a request can't be served, or undefined when it can. Only this server's own address is accepted as the Host
 * (so a rebound domain can't reach it), a request from another page's origin is refused, a change must come from
 * this page's origin, and everything but signing in needs the session cookie.
 */
export function refusalOf(request: IncomingMessage, url: URL, session: Session): Refusal | undefined {
  const expected = origin(session.port);
  if (request.headers.host !== `${HOST}:${session.port}`)
    return { status: 403, message: "Open Codual Variants from the link in your terminal." };
  const from = request.headers.origin;
  if (from !== undefined && from !== expected)
    return { status: 403, message: "Other sites can't use Codual Variants." };
  if (!SAFE_METHODS.has(request.method ?? "") && from !== expected) {
    return { status: 403, message: "Changes must come from the Codual Variants page." };
  }
  if (url.pathname.startsWith(SESSION_PATH)) return undefined;
  if (!sameSecret(cookieOf(request, cookieName(session.port)) ?? "", session.token)) {
    return { status: 401, message: "Open the link Codual printed in your terminal." };
  }
  return undefined;
}

/** Whether the sign-in link carries the session's token. */
export const isSessionLink = (url: string, session: Session) =>
  sameSecret(url.slice(SESSION_PATH.length), session.token);

/**
 * The request's URL with `.` and `..` resolved, or null when it isn't one; the checks and the router both read it,
 * so they agree on the path.
 */
export const requestUrl = (request: IncomingMessage) => URL.parse(request.url ?? "/", `http://${HOST}`);

function cookieOf(request: IncomingMessage, name: string): string | undefined {
  for (const pair of (request.headers.cookie ?? "").split(";")) {
    const [key, ...value] = pair.trim().split("=");
    if (key === name) return value.join("=");
  }
  return undefined;
}

function sameSecret(given: string, expected: string): boolean {
  const [left, right] = [Buffer.from(given), Buffer.from(expected)];
  return left.length === right.length && timingSafeEqual(left, right);
}
