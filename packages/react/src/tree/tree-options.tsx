import { Check, Ellipsis, X } from "lucide-react";
import { type RefObject, useId } from "react";
import { Button, FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu.js";
import type { OutlineView } from "./use-outline-view.js";

interface TreeOptionsProps {
  readonly view: OutlineView;
  /** Starts choosing what to archive; `null` when the source can't archive. */
  readonly onStartChoosing: (() => void) | null;
  readonly triggerRef: RefObject<HTMLButtonElement | null>;
}

/** The header's ⋯ menu: Path only, Collapse all and Archive…. */
export function TreeOptions({ view, onStartChoosing, triggerRef }: TreeOptionsProps) {
  const hint = useId();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button ref={triggerRef} variant="ghost" size="icon-sm" aria-label="Tree options" className="size-7">
          <Ellipsis aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-64">
        <DropdownMenuCheckboxItem
          aria-label="Path only"
          aria-describedby={hint}
          checked={view.isPathOnly}
          onCheckedChange={view.setPathOnly}
          className="items-start"
        >
          <Check aria-hidden className={cn("mt-0.5 size-4 shrink-0", !view.isPathOnly && "invisible")} />
          <span>
            Path only
            <span id={hint} className="block text-variants-meta text-muted-foreground">
              Shows only the rounds that led to what's on your phone.
            </span>
          </span>
        </DropdownMenuCheckboxItem>
        <DropdownMenuItem onSelect={view.collapseAll} className="pl-8.5">
          Collapse all
        </DropdownMenuItem>
        {onStartChoosing !== null && (
          <DropdownMenuItem onSelect={onStartChoosing} className="pl-8.5">
            Archive…
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** "Path only ×" in the header while it is on, so hidden rounds are never a mystery; clicking it turns it off. */
export function PathOnlyChip({ onTurnOff }: { readonly onTurnOff: () => void }) {
  return (
    <button
      type="button"
      aria-label="Path only: turn off"
      onClick={onTurnOff}
      className={cn(
        "inline-flex min-h-6 shrink-0 cursor-pointer items-center gap-1 rounded-full bg-muted px-2 text-variants-caption font-medium whitespace-nowrap hover:bg-accent",
        FOCUS_RING,
      )}
    >
      Path only
      <X aria-hidden className="size-3" />
    </button>
  );
}
