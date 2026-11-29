import { randomUUID } from "node:crypto";
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { type Find, imageTypeOfBase64, MAX_REFERENCE_BYTES } from "@codual/variants-core";
import { API, type ShownFind } from "../api.js";

const TIMEOUT_MS = 10_000;
/** The session keeps at most this many pictures, liked ones included, and this many bytes of them in all. */
export const MAX_PICTURES = 24;
export const MAX_PICTURES_BYTES = 24_000_000;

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

interface DownloadOptions {
  readonly signal: AbortSignal;
  readonly isAllowed: (address: string) => boolean;
  /** The bytes this search may still download, shared by its pictures. */
  readonly budget: { left: number };
}

const NOT_ALLOWED = "That picture's address isn't allowed.";

/**
 * Downloads one picture: http(s) only, public addresses only (checked as each connection is made, so DNS can't
 * swap one in), no redirects, cookies or credentials, at most 2 MB within 10 seconds, and only a png, jpg or webp
 * by its bytes.
 */
export async function downloadPicture(url: string, options: DownloadOptions) {
  const target = new URL(url);
  if (target.protocol !== "http:" && target.protocol !== "https:") throw new Error(NOT_ALLOWED);
  if (target.username !== "" || target.password !== "") throw new Error(NOT_ALLOWED);
  const literal = target.hostname.replace(/^\[|\]$/g, "");
  if (isIP(literal) !== 0 && !options.isAllowed(literal)) throw new Error(NOT_ALLOWED);
  const lookup: LookupFunction = (hostname, lookupOptions, done) =>
    dnsLookup(hostname, { ...lookupOptions, all: true }, (error, addresses: LookupAddress[]) => {
      if (error !== null) return done(error, "", 0);
      if (addresses.length === 0 || addresses.some((each) => !options.isAllowed(each.address)))
        return done(new Error(NOT_ALLOWED), "", 0);
      if (lookupOptions.all === true) return done(null, addresses);
      const [first] = addresses;
      return done(null, first?.address ?? "", first?.family ?? 4);
    });
  const signal = AbortSignal.any([AbortSignal.timeout(TIMEOUT_MS), options.signal]);
  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    const send = target.protocol === "https:" ? httpsRequest : httpRequest;
    send(target, { lookup, signal, headers: { accept: "image/png,image/jpeg,image/webp" } }, resolve)
      .on("error", reject)
      .end();
  });
  try {
    if (response.statusCode !== 200) throw new Error("That picture couldn't be downloaded.");
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of response) {
      const buffer: Buffer = chunk;
      size += buffer.length;
      options.budget.left -= buffer.length;
      if (size > MAX_REFERENCE_BYTES || options.budget.left < 0)
        throw new Error("That picture is too large.");
      chunks.push(buffer);
    }
    const data = Buffer.concat(chunks);
    const type = imageTypeOfBase64(data.subarray(0, 12).toString("base64"));
    if (type === undefined) throw new Error("That isn't a png, jpg or webp picture.");
    return { data, type };
  } finally {
    response.destroy();
  }
}

export interface Picture {
  readonly data: Buffer;
  readonly type: string;
}

/**
 * The pictures of the last search, in memory only, for the page to show: a new search, closing the gallery or
 * stopping a search drops them, and only those added to an ask are kept, by the page.
 */
export class FindPictures {
  readonly #pictures = new Map<string, Picture>();
  /** The save going, which a new save or clearing stops, so its late pictures are never kept. */
  #saving = new AbortController();

  /** Tests that serve pictures from this machine widen `isAllowed`. */
  constructor(private readonly isAllowed: (address: string) => boolean = isPublicAddress) {}

  /**
   * Downloads each find's picture in place of the last search's, keeping those of `kept` finds (the ones the user
   * liked); a find without one shows none.
   */
  async save(
    finds: readonly Find[],
    signal: AbortSignal,
    kept: readonly ShownFind[] = [],
  ): Promise<ShownFind[]> {
    this.#saving.abort();
    const saving = new AbortController();
    this.#saving = saving;
    const stopped = AbortSignal.any([signal, saving.signal]);
    const keep = new Set(kept.map((find) => find.image?.slice(API.findPictures.length)));
    for (const name of this.#pictures.keys()) if (!keep.has(name)) this.#pictures.delete(name);
    const retained = [...this.#pictures.values()].reduce((total, picture) => total + picture.data.length, 0);
    const budget = { left: MAX_PICTURES_BYTES - retained };
    const room = MAX_PICTURES - this.#pictures.size;
    const saved = new Map<string, Picture>();
    const shown = await Promise.all(
      finds.map(async ({ imageUrl, ...find }, index): Promise<ShownFind> => {
        if (imageUrl === undefined || index >= room) return find;
        try {
          const picture = await downloadPicture(imageUrl, {
            signal: stopped,
            isAllowed: this.isAllowed,
            budget,
          });
          const name = `${randomUUID()}.${picture.type}`;
          saved.set(name, picture);
          return { ...find, image: `${API.findPictures}${name}` };
        } catch {
          return find;
        }
      }),
    );
    stopped.throwIfAborted();
    for (const [name, picture] of saved) this.#pictures.set(name, picture);
    return shown;
  }

  get(name: string): Picture | undefined {
    return this.#pictures.get(name);
  }

  clear(): void {
    this.#saving.abort();
    this.#pictures.clear();
  }
}
