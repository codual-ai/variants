import { MAX_EXPLORE, MIN_EXPLORE } from "@codual/variants-core/browser";
import { ChevronDown } from "lucide-react";
import { variantCount } from "../ask-summary.js";
import { ScreenPicker } from "../top-bar/screen-picker.js";
import type { AskMode } from "../types.js";
import { FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu.js";
import type { AskFrom } from "./ask-box-props.js";

const COUNTS = Array.from({ length: MAX_EXPLORE - MIN_EXPLORE + 1 }, (_, index) => MIN_EXPLORE + index);

export interface FromLineProps {
  readonly askMode: AskMode;
  readonly from: AskFrom;
  readonly count: number;
  /** Absent where the host picks the count. */
  readonly onCountChange: ((count: number) => void) | undefined;
}

/**
 * What the next ask grows from: "Explore from Warm glow table · 3 variants", "Refine Warm glow table", or "Explore from
 * Paywall" from your current screen, as the screen list names it; with the screen first where the ask box picks it:
 * "Paywall ▾ · Explore from Warm glow table", or just "Paywall ▾" from your current screen, which that already names.
 */
export function FromLine({ askMode, from, count, onCountChange }: FromLineProps) {
  const { screen } = from;
  const isNamedByScreen = screen !== null && from.isCurrentScreen;
  return (
    <div className="@container/from flex h-8 min-w-0 items-center gap-1.5 px-3 pt-2 text-variants-meta text-muted-foreground">
      {screen !== null && (
        // Each name keeps some room in a narrow box.
        <span className="-ml-1 flex min-w-14 shrink">
          <ScreenPicker {...screen} look="line" />
        </span>
      )}
      {!isNamedByScreen && (
        <>
          {screen !== null && <span aria-hidden>·</span>}
          {/* Said only to screen readers in a narrow box, so the names fit; Explore / Refine below shows it too. */}
          <span className={cn("shrink-0", screen !== null && "@max-[300px]/from:sr-only")}>
            {askMode === "refine" ? "Refine " : "Explore from "}
          </span>
          <span className="min-w-12 truncate font-medium text-foreground">{from.name}</span>
        </>
      )}
      {askMode === "explore" && onCountChange !== undefined && (
        <>
          <span aria-hidden>·</span>
          <CountMenu count={count} onCountChange={onCountChange} />
        </>
      )}
    </div>
  );
}

function CountMenu({
  count,
  onCountChange,
}: {
  readonly count: number;
  readonly onCountChange: (count: number) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Variants per ask: ${count}`}
        className={cn(
          "inline-flex h-6 shrink-0 cursor-pointer items-center gap-1 rounded-md px-1 text-variants-meta font-medium whitespace-nowrap text-foreground hover:bg-accent",
          FOCUS_RING,
        )}
      >
        {variantCount(count)}
        <ChevronDown aria-hidden className="size-3.5 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-28">
        <DropdownMenuRadioGroup
          value={String(count)}
          onValueChange={(value) => {
            const next = COUNTS.find((option) => String(option) === value);
            if (next !== undefined) onCountChange(next);
          }}
        >
          {COUNTS.map((option) => (
            <DropdownMenuRadioItem key={option} value={String(option)}>
              {variantCount(option)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
