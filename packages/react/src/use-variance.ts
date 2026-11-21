import { useCallback, useSyncExternalStore } from "react";
import type { VarianceSnapshot, VarianceSource } from "./types.js";

/** The source's latest snapshot, re-rendering whenever it changes. */
export function useVarianceSnapshot(source: VarianceSource): VarianceSnapshot {
  const subscribe = useCallback((onChange: () => void) => source.subscribe(onChange), [source]);
  const snapshot = useCallback(() => source.snapshot(), [source]);
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
