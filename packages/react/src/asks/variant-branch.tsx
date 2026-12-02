import { Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "../ui/button.js";
import { Tooltip } from "../ui/tooltip.js";

const COPIED_MS = 1500;
const COPY_RESULT = { idle: "", copied: "Copied", failed: "Can’t copy" } as const;

/** The variant's branch as a copy icon, whose tooltip names it, then says whether the click copied it. */
export function VariantBranch({ branch }: { readonly branch: string }) {
  const [copy, setCopy] = useState<keyof typeof COPY_RESULT>("idle");
  const [isPointedAt, setPointedAt] = useState(false);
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
      <Tooltip
        content={result || `Copy branch: ${branch}`}
        // Open while pointed at or focused, and while it answers a click; Escape or leaving closes either.
        open={isPointedAt || result !== ""}
        onOpenChange={(isOpen) => {
          setPointedAt(isOpen);
          if (!isOpen) setCopy("idle");
        }}
      >
        <Button
          variant="outline"
          aria-label={`Copy branch name: ${branch}`}
          onClick={() => void copyBranch()}
          className="size-8 rounded-md"
        >
          <Copy aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        </Button>
      </Tooltip>
      <span aria-live="polite" className="sr-only select-none">
        {result}
      </span>
    </>
  );
}
