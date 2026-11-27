import { useCallback, useSyncExternalStore } from "react";
import type { VariantsSnapshot, VariantsSource } from "./types.js";

/** The source's latest snapshot, re-rendering whenever it changes. */
export function useVariantsSnapshot(source: VariantsSource): VariantsSnapshot {
  const subscribe = useCallback((onChange: () => void) => source.subscribe(onChange), [source]);
  const snapshot = useCallback(() => source.snapshot(), [source]);
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
