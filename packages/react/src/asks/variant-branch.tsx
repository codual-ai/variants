import { Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { Tooltip } from "../ui/tooltip.js";

const COPIED_MS = 1500;
const COPY_RESULT = { idle: "", copied: "Copied", failed: "Can’t copy" } as const;

/** The variant's branch, which copies its name; only its icon where there's no room for the name. */
export function VariantBranch({ branch }: { readonly branch: string }) {
  const [copy, setCopy] = useState<keyof typeof COPY_RESULT>("idle");
  useEffect(() => {
    if (copy === "idle") return;
    const timer = setTimeout(() => setCopy("idle"), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copy]);
  const copyBranch = async () => {
    try {
      await navigator.clipboard.writeText(branch);
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
  };
  const result = COPY_RESULT[copy];
  return (
    <>
      <Tooltip content={`Copy ${branch}`}>
        <Button
          variant="outline"
          aria-label={`Copy branch name: ${branch}`}
          onClick={() => void copyBranch()}
          className="h-8 min-w-8 rounded-md px-2 font-mono text-variants-meta font-normal"
        >
          <Copy aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          <span className={cn("max-w-40 truncate", result === "" && "hidden @min-[800px]/bar:inline")}>
            {result || branch}
          </span>
        </Button>
      </Tooltip>
      <span aria-live="polite" className="sr-only select-none">
        {result}
      </span>
    </>
  );
}
