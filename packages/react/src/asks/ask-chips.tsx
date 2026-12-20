import { cn } from "../ui/cn.js";
import { LockChip, type LockChipProps } from "./lock-chip.js";
import { ScopeChip, type ScopeChipProps } from "./scope-chip.js";

interface AskChipsProps {
  /** Why asking isn't possible right now, above the chips; `null` when it is. */
  readonly unavailable: string | null;
  readonly scope: ScopeChipProps;
  /** `null` for a Refine, which locks nothing. */
  readonly lock: LockChipProps | null;
  /** Called when a chip takes focus, so the Selector steps aside. */
  readonly onControlFocus: () => void;
  /** Whether a line sets them off from what's above, as the box's last row. */
  readonly isOwnRow: boolean;
}

/** The ask box's chips: what the ask changes, then what it locks. */
export function AskChips({ unavailable, scope, lock, onControlFocus, isOwnRow }: AskChipsProps) {
  return (
    <div
      className={cn("flex flex-wrap items-center gap-1.5 p-2", isOwnRow && "border-t border-border")}
      onFocusCapture={onControlFocus}
    >
      {unavailable !== null && (
        <p className="basis-full px-1 text-variants-meta text-muted-foreground">{unavailable}</p>
      )}
      <ScopeChip {...scope} />
      {lock !== null && <LockChip {...lock} />}
    </div>
  );
}
