import { LockChip, type LockChipProps } from "./lock-chip.js";
import { ScopeChip, type ScopeChipProps } from "./scope-chip.js";

interface AskChipsProps {
  /** Why asking isn't possible right now, above the chips; `null` when it is. */
  readonly unavailable: string | null;
  readonly scope: ScopeChipProps;
  readonly lock: LockChipProps;
  /** Called when a chip takes focus, so the Selector steps aside. */
  readonly onControlFocus: () => void;
}

/** The ask box's last row: what the ask changes, then what it locks. */
export function AskChips({ unavailable, scope, lock, onControlFocus }: AskChipsProps) {
  return (
    <div
      className="flex flex-wrap items-center gap-1.5 border-t border-border p-2"
      onFocusCapture={onControlFocus}
    >
      {unavailable !== null && (
        <p className="basis-full px-1 text-variants-meta text-muted-foreground">{unavailable}</p>
      )}
      <ScopeChip {...scope} />
      <LockChip {...lock} />
    </div>
  );
}
