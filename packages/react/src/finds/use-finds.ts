import { useEffect, useRef, useState } from "react";
import type { MoreFinds, ShownFind, VariantsSource } from "../types.js";

// "Find more" skips the most recent pages shown, as many as keep its request well under the host's 64 KiB limit.
const MAX_SKIPPED = 200;
const MAX_MORE_BYTES = 48_000;

const bytesOf = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;

/** The newest pages that fit in a "Find more" request beside the liked finds. */
function skippedPages(seen: readonly string[], liked: readonly ShownFind[]): string[] {
  let left = MAX_MORE_BYTES - bytesOf(liked);
  const kept: string[] = [];
  for (const url of seen.slice(-MAX_SKIPPED).reverse()) {
    left -= bytesOf(url) + 1;
    if (left < 0) break;
    kept.push(url);
  }
  return kept.reverse();
}

export type Search =
  | { readonly kind: "idle" }
  | { readonly kind: "searching" }
  | { readonly kind: "failed" }
  | { readonly kind: "found"; readonly finds: readonly ShownFind[] };

const IDLE: Search = { kind: "idle" };

/**
 * Searches for inspiration, one at a time: a new one cancels the last. "Find more" keeps the liked finds pinned
 * and searches again, skipping every page shown since the first search.
 */
export function useFinds(source: Pick<VariantsSource, "find" | "clearFinds">) {
  const [search, setSearch] = useState<Search>(IDLE);
  const [pinned, setPinned] = useState<readonly ShownFind[]>([]);
  const [query, setQuery] = useState("");
  const [isMore, setMore] = useState(false);
  const seen = useRef(new Set<string>());
  const running = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      running.current?.abort();
      source.clearFinds?.();
    },
    [source],
  );
  const stop = () => {
    running.current?.abort();
    running.current = null;
  };
  const run = (next: string, more?: MoreFinds) => {
    if (source.find === undefined) return;
    stop();
    setQuery(next);
    setSearch({ kind: "searching" });
    const controller = new AbortController();
    running.current = controller;
    const settle = (result: Search) => {
      if (running.current !== controller) return;
      if (result.kind === "found") for (const find of result.finds) seen.current.add(find.url);
      setSearch(result);
    };
    source.find(next, controller.signal, more).then(
      (finds) => settle({ kind: "found", finds }),
      () => settle({ kind: "failed" }),
    );
  };
  return {
    search,
    /** The finds liked before "Find more", shown above what it finds. */
    pinned,
    query,
    /** Whether the last search was "Find more". */
    isMore,
    start: (next: string) => {
      seen.current.clear();
      setPinned([]);
      setMore(false);
      run(next);
    },
    more: (liked: readonly ShownFind[]) => {
      setPinned(liked);
      setMore(true);
      run(query, { seen: skippedPages([...seen.current], liked), liked });
    },
    cancel: () => {
      stop();
      setSearch(IDLE);
      if (pinned.length === 0) source.clearFinds?.();
    },
    /** Ends it all, as when the gallery closes: the host lets go of every picture. */
    close: () => {
      stop();
      setSearch(IDLE);
      setPinned([]);
      setMore(false);
      seen.current.clear();
      source.clearFinds?.();
    },
  };
}

export type Finds = ReturnType<typeof useFinds>;
