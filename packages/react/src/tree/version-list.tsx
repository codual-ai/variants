import type { Variant } from "@codual/variants-core/browser";
import { Check, LoaderCircle } from "lucide-react";
import { FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { canPreview } from "../variant-state.js";
import { CONTINUING, type Version } from "./versions.js";

interface VersionListProps {
  readonly design: Variant;
  readonly versions: readonly Version[];
  readonly byId: ReadonlyMap<string, Variant>;
  /** "row" has room for the numbers only; their words are in the tooltip. */
  readonly look: "list" | "row";
  readonly className?: string;
  readonly previewing: string;
  readonly base: string;
  readonly onPreview: (variantId: string) => void;
}

/** "v1 · v2 Bigger score badges · v3 …", a design's versions: each shows that version on the phone. */
export function VersionList(props: VersionListProps) {
  const { design, versions, byId, previewing, base, onPreview } = props;
  const isRow = props.look === "row";
  const lines = [{ id: design.id, number: 1, text: "" }, ...versions];
  return (
    <ul
      aria-label="Versions"
      className={cn(isRow ? "flex flex-wrap gap-x-2" : "border-l-2 border-border pl-2", props.className)}
    >
      {lines.map((line) => {
        const variant = byId.get(line.id);
        const isReady = variant !== undefined && canPreview(variant);
        const isBase = line.id === base;
        return (
          <li key={line.id}>
            <button
              type="button"
              aria-pressed={previewing === line.id}
              aria-disabled={!isReady || undefined}
              aria-label={`v${line.number}${line.text === "" ? "" : `, ${line.text}`}${isBase ? CONTINUING : ""}`}
              title={line.text === "" ? undefined : line.text}
              onClick={() => isReady && onPreview(line.id)}
              className={cn(
                "flex w-full cursor-pointer items-center gap-1 rounded-sm text-left text-variants-caption text-muted-foreground hover:text-foreground aria-pressed:font-medium aria-pressed:text-foreground",
                isRow ? "min-h-6 min-w-6" : "h-5 min-w-0",
                FOCUS_RING,
              )}
            >
              <span className="shrink-0 tabular-nums">v{line.number}</span>
              {isBase && <Check aria-hidden className="size-3 shrink-0" />}
              {isReady ? (
                !isRow && <span className="truncate">{line.text}</span>
              ) : (
                <LoaderCircle aria-hidden className="size-3 shrink-0 animate-spin motion-reduce:hidden" />
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
