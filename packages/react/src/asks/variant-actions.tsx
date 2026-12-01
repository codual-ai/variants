import { CircleCheck, LoaderCircle } from "lucide-react";
import type { UsedVariant } from "../types.js";
import { Button } from "../ui/button.js";
import { LINK } from "../ui/link.js";
import { Tooltip } from "../ui/tooltip.js";
import type { PreviewStatus } from "../variant-state.js";

const WAIT_FOR_PREVIEW = "Wait for the preview to apply it";
const NO_PREVIEW = "No preview. Check the code changes before applying it.";

/** What happened to the last Apply to code or Undo of the variant on the phone. */
export type VariantAction =
  | { readonly kind: "idle" }
  | { readonly kind: "busy"; readonly action: "use" | "undo" }
  | { readonly kind: "failed"; readonly reason: string };

/** What applying does to the variant already in your code, or did: "Replaces Sets parted by gaps, applied earlier". */
export const replacesLine = (earlier: string) => `Replaces ${earlier}, applied earlier`;

export const isBusy = (action: VariantAction, kind: "use" | "undo") =>
  action.kind === "busy" && action.action === kind;

/** Why Apply to code waits, or a note when the preview failed; nothing once it is ready. */
function tipFor(status: PreviewStatus): string | undefined {
  if (status.kind === "ready") return undefined;
  return status.kind === "failed" ? NO_PREVIEW : WAIT_FOR_PREVIEW;
}

interface ApplyChipProps {
  readonly status: PreviewStatus;
  readonly action: VariantAction;
  readonly onUse: () => void;
}

/** Apply to code: waits for the real preview, takes one click, and says so while it works. */
export function ApplyChip({ status, action, onUse }: ApplyChipProps) {
  const isWaiting = status.kind !== "ready" && status.kind !== "failed";
  const isUsing = isBusy(action, "use");
  const tip = tipFor(status);
  const button = (
    <Button
      variant="outline"
      aria-disabled={isWaiting || isUsing || undefined}
      onClick={() => {
        if (!isWaiting && !isUsing) onUse();
      }}
      className="h-8 rounded-md px-3 text-variants-meta"
    >
      {isUsing && <LoaderCircle aria-hidden className="animate-spin" />}
      {isUsing ? "Applying…" : "Apply to code"}
    </Button>
  );
  return tip === undefined ? button : <Tooltip content={tip}>{button}</Tooltip>;
}

interface UsedLineProps {
  readonly name: string;
  readonly used: UsedVariant;
  /** The name of the variant it replaced in the code, which Undo puts back. */
  readonly replaced: string | undefined;
  readonly onUndo: (() => void) | undefined;
  readonly isUndoing: boolean;
}

/**
 * "Warm glow table is now in your code · 3 files · See changes · Undo", with "Replaces Sets parted by gaps, applied
 * earlier" when it took another's place, which Undo puts back.
 */
export function UsedLine({ name, used, replaced, onUndo, isUndoing }: UsedLineProps) {
  const files = used.files === undefined ? "" : ` · ${used.files} ${used.files === 1 ? "file" : "files"}`;
  return (
    <p role="status" className="flex flex-wrap items-center gap-x-2 text-variants-meta">
      <CircleCheck aria-hidden className="size-4 shrink-0 text-variants-success" />
      <span className="wrap-anywhere">
        <span className="font-medium">{name}</span> is now in your code{files}
      </span>
      {replaced !== undefined && <span className="text-muted-foreground">{replacesLine(replaced)}</span>}
      <a href={used.diffUrl} target="_blank" rel="noreferrer" className={LINK}>
        See changes
      </a>
      {used.canUndo && onUndo !== undefined && (
        <Button
          variant="ghost"
          size="xs"
          aria-disabled={isUndoing || undefined}
          onClick={() => !isUndoing && onUndo()}
          className="h-6"
        >
          {isUndoing && <LoaderCircle aria-hidden className="animate-spin" />}
          Undo
        </Button>
      )}
    </p>
  );
}
