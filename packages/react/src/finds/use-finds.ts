import { useEffect, useRef, useState } from "react";
import type { MoreFinds, ShownFind, VariantsSource } from "../types.js";

// The most recent pages "Find more" asks to skip, well within what a search request takes.
const MAX_SKIPPED = 200;

/** No search, one going, one that failed, or what it found. */
export type Search = null | "searching" | "failed" | readonly ShownFind[];

/**
 * Searches for inspiration, one at a time: a new one cancels the last. "Find more" keeps the liked finds pinned
 * and searches again, skipping every page shown since the first search.
 */
export function useFinds(source: Pick<VariantsSource, "find" | "clearFinds">) {
  const [search, setSearch] = useState<Search>(null);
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
    setSearch("searching");
    const controller = new AbortController();
    running.current = controller;
    const settle = (result: Search) => {
      if (running.current !== controller) return;
      if (typeof result !== "string" && result !== null)
        for (const each of result) seen.current.add(each.url);
      setSearch(result);
    };
    source.find(next, controller.signal, more).then(settle, () => settle("failed"));
  };
  return {
    search,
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
      run(query, { seen: [...seen.current].slice(-MAX_SKIPPED), liked });
    },
    cancel: () => {
      stop();
      setSearch(null);
      if (pinned.length === 0) source.clearFinds?.();
    },
    /** Ends it all, as when the gallery closes: the host lets go of every picture. */
    close: () => {
      stop();
      setSearch(null);
      setPinned([]);
      setMore(false);
      seen.current.clear();
      source.clearFinds?.();
    },
  };
}

export type Finds = ReturnType<typeof useFinds>;
