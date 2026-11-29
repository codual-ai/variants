import { API, type ShownFind, shownFindsSchema } from "../api.js";

// `@codual/variants-react`'s FindInspiration, written out so the server's tests can load this file.
type FindInspiration = (
  query: string,
  signal: AbortSignal,
  more?: { readonly seen: readonly string[]; readonly liked: readonly ShownFind[] },
) => Promise<ShownFind[]>;

const post = (url: string, body: unknown, signal?: AbortSignal) =>
  fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    ...(signal !== undefined && { signal }),
  });

/** Searching through the local server, offered only when the user's coding agent can search. */
export function findFor(canFind: boolean): { find: FindInspiration; clearFinds: () => void } | undefined {
  if (!canFind) return undefined;
  return {
    find: async (query, signal, more) => {
      const response = await post(API.find, { query, ...(more !== undefined && { more }) }, signal);
      if (!response.ok) throw new Error(await response.text());
      return shownFindsSchema.parse(await response.json());
    },
    // The server keeps a search's pictures only while the gallery shows them.
    clearFinds: () => void post(API.clearFinds, {}).catch(() => undefined),
  };
}
