/** The main button above the phone, in each of its states: save, then copy. */

import { LoaderCircle } from "lucide-react";
import { Button } from "../ui/button.js";
import { Tooltip } from "../ui/tooltip.js";
import { COPY_RESULT, useCopy } from "../ui/use-copy.js";
import { BAR_BUTTON } from "./variant-actions.js";

/** Whether a button that does work can be pressed now. */
export type Readiness =
  | { readonly kind: "ready"; readonly note?: string | undefined }
  | { readonly kind: "blocked"; readonly why: string }
  | { readonly kind: "working" };

/** Everything the main button can be, with what each state needs and nothing else. */
export type MainButton =
  | { readonly kind: "save"; readonly readiness: Readiness; readonly onSave: () => void }
  | { readonly kind: "copy"; readonly branch: string };

/** Marks the main button, where the keyboard goes back to from the toast about it. */
const MAIN_BUTTON = { "data-variants-main": "" } as const;
export const MAIN_BUTTON_SELECTOR = "[data-variants-main]";

/** What the button's tooltip says: why it's off, or a note while it's on; `null` for nothing. */
function readTip(readiness: Readiness): string | null {
  if (readiness.kind === "blocked") return readiness.why;
  if (readiness.kind === "ready") return readiness.note ?? null;
  return null;
}

interface SaveBranchButtonProps {
  readonly readiness: Readiness;
  readonly onPress: () => void;
}

/** Save as branch: off with a reason while it can't, one press, and it says so while it works. */
export function SaveBranchButton({ readiness, onPress }: SaveBranchButtonProps) {
  const isWorking = readiness.kind === "working";
  const tip = readTip(readiness);
  const press = () => {
    if (readiness.kind === "ready") onPress();
  };
  // Always inside the tooltip, with or without a tip, so the button stays the same one, and keeps the keyboard.
  return (
    <Tooltip content={tip}>
      <Button
        {...MAIN_BUTTON}
        aria-disabled={readiness.kind !== "ready" || undefined}
        onClick={press}
        className={BAR_BUTTON}
      >
        {isWorking && <LoaderCircle aria-hidden className="animate-spin" />}
        {isWorking ? "Saving…" : "Save as branch"}
      </Button>
    </Tooltip>
  );
}

/** Copy branch, for a variant saved as one: copies the branch's name, and says for a moment whether it could. */
export function CopyBranchButton({ branch }: { readonly branch: string }) {
  const { state, copy } = useCopy(branch);
  return (
    <Button {...MAIN_BUTTON} variant="outline" onClick={copy} className={BAR_BUTTON}>
      <span aria-live="polite">{COPY_RESULT[state] || "Copy branch"}</span>
    </Button>
  );
}
