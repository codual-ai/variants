import { useEffect, useState } from "react";

const COPIED_MS = 1500;

/** What a copy says once tried, by how it went. */
export const COPY_RESULT = { idle: "", copied: "Copied", failed: "Can’t copy" } as const;

/** Copies `text` to the clipboard, and says for a moment whether it could. */
export function useCopy(text: string) {
  const [state, setState] = useState<keyof typeof COPY_RESULT>("idle");
  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => setState("idle"), COPIED_MS);
    return () => clearTimeout(timer);
  }, [state]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
  };
  return { state, copy: () => void copy() };
}
