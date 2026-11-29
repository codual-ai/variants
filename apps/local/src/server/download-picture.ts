import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { imageTypeOfBase64, MAX_REFERENCE_BYTES } from "@codual/variants-core";

const TIMEOUT_MS = 10_000;
const NOT_ALLOWED = "That picture's address isn't allowed.";
const IPV6_BRACKETS = /^\[|\]$/g;

// Addresses on this machine or its network, which a find's picture must never reach.
const PRIVATE = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const)
  PRIVATE.addSubnet(address, prefix, "ipv4");
for (const [address, prefix] of [
  ["::", 96],
  ["::1", 128],
  ["64:ff9b::", 96],
  ["2002::", 16],
  ["fc00::", 7],
  ["fe80::", 10],
  ["fec0::", 10],
] as const)
  PRIVATE.addSubnet(address, prefix, "ipv6");

/** Whether an address is on the public internet; an IPv4-mapped IPv6 address is checked as its IPv4 one. */
export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  return family !== 0 && !PRIVATE.check(address, family === 4 ? "ipv4" : "ipv6");
}

export interface Picture {
  readonly data: Buffer;
  readonly type: string;
}

interface DownloadOptions {
  readonly signal: AbortSignal;
  readonly isAllowed: (address: string) => boolean;
  /** The bytes this search may still download, shared by its pictures. */
  readonly budget: { left: number };
}

/**
 * Downloads one picture: http(s) only, public addresses only (checked as each connection is made, so DNS can't
 * swap one in), no redirects, cookies or credentials, at most 2 MB within 10 seconds, and only a png, jpg or webp
 * by its bytes.
 */
export async function downloadPicture(url: string, options: DownloadOptions): Promise<Picture> {
  const target = allowedUrl(url, options.isAllowed);
  const lookup = allowedLookup(options.isAllowed);
  const signal = AbortSignal.any([AbortSignal.timeout(TIMEOUT_MS), options.signal]);
  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    const send = target.protocol === "https:" ? httpsRequest : httpRequest;
    send(target, { lookup, signal, headers: { accept: "image/png,image/jpeg,image/webp" } }, resolve)
      .on("error", reject)
      .end();
  });
  try {
    if (response.statusCode !== 200) throw new Error("That picture couldn't be downloaded.");
    const data = await readCapped(response, options.budget);
    const type = imageTypeOfBase64(data.subarray(0, 12).toString("base64"));
    if (type === undefined) throw new Error("That isn't a png, jpg or webp picture.");
    return { data, type };
  } finally {
    response.destroy();
  }
}

function allowedUrl(url: string, isAllowed: (address: string) => boolean): URL {
  const target = new URL(url);
  if (target.protocol !== "http:" && target.protocol !== "https:") throw new Error(NOT_ALLOWED);
  if (target.username !== "" || target.password !== "") throw new Error(NOT_ALLOWED);
  const literal = target.hostname.replace(IPV6_BRACKETS, "");
  if (isIP(literal) !== 0 && !isAllowed(literal)) throw new Error(NOT_ALLOWED);
  return target;
}

/** A DNS lookup that refuses a host if any of its addresses isn't allowed, so the connection uses a checked one. */
function allowedLookup(isAllowed: (address: string) => boolean): LookupFunction {
  return (hostname, lookupOptions, done) =>
    dnsLookup(hostname, { ...lookupOptions, all: true }, (error, addresses: LookupAddress[]) => {
      if (error !== null) return done(error, "", 0);
      if (addresses.length === 0 || addresses.some((each) => !isAllowed(each.address)))
        return done(new Error(NOT_ALLOWED), "", 0);
      if (lookupOptions.all === true) return done(null, addresses);
      const [first] = addresses;
      return done(null, first?.address ?? "", first?.family ?? 4);
    });
}

async function readCapped(response: IncomingMessage, budget: { left: number }): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of response) {
    const buffer: Buffer = chunk;
    size += buffer.length;
    budget.left -= buffer.length;
    if (size > MAX_REFERENCE_BYTES || budget.left < 0) throw new Error("That picture is too large.");
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
}
