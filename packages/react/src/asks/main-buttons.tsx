/** The main button above the phone, in each of its states: save, copy, create, confirm or view. */

import { LoaderCircle } from "lucide-react";
import type { PullRequestPlan } from "../types.js";
import { Button, buttonVariants } from "../ui/button.js";
import { cn } from "../ui/cn.js";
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
  | { readonly kind: "copy"; readonly branch: string }
  | { readonly kind: "create"; readonly readiness: Readiness; readonly onCreate: () => void }
  /** Create pull request was pressed, and what would be pushed is being worked out. */
  | { readonly kind: "planning" }
  | {
      /** Create pull request was pressed, and the user is asked before anything is pushed. */
      readonly kind: "confirm";
      readonly plan: PullRequestPlan;
      readonly onConfirm: (asksBeforePullRequest: boolean) => void;
      readonly onCancel: () => void;
    }
  | { readonly kind: "view"; readonly url: string };

/** How loud a bar button is: the main one, or beside Fix it, which is the main one then. */
export type BarEmphasis = "default" | "outline";

/** Marks the main button, where the keyboard goes back to from the toast and the question about it. */
const MAIN_BUTTON = { "data-variants-main": "" } as const;
export const MAIN_BUTTON_SELECTOR = "[data-variants-main]";

interface WorkButtonProps {
  readonly label: string;
  readonly workingLabel: string;
  readonly readiness: Readiness;
  /** Absent while there is nothing to press it for, as under the question. */
  readonly onPress?: (() => void) | undefined;
  readonly emphasis?: BarEmphasis | undefined;
}

/** What the button's tooltip says: why it's off, or a note while it's on; `null` for nothing. */
function readTip(readiness: Readiness): string | null {
  if (readiness.kind === "blocked") return readiness.why;
  if (readiness.kind === "ready") return readiness.note ?? null;
  return null;
}

/** A main button that does work: off with a reason while it can't, one press, and it says so while it works. */
function WorkButton({ label, workingLabel, readiness, onPress, emphasis = "default" }: WorkButtonProps) {
  const isWorking = readiness.kind === "working";
  const tip = readTip(readiness);
  const press = () => {
    if (readiness.kind === "ready") onPress?.();
  };
  // Always inside the tooltip, with or without a tip, so the button stays the same one, and keeps the keyboard.
  return (
    <Tooltip content={tip}>
      <Button
        {...MAIN_BUTTON}
        variant={emphasis}
        aria-disabled={readiness.kind !== "ready" || undefined}
        onClick={press}
        className={BAR_BUTTON}
      >
        {isWorking && <LoaderCircle aria-hidden className="animate-spin" />}
        {isWorking ? workingLabel : label}
      </Button>
    </Tooltip>
  );
}

export interface PressedButtonProps {
  readonly readiness: Readiness;
  /** Absent while there is nothing to press it for, as under the question. */
  readonly onPress?: (() => void) | undefined;
  readonly emphasis?: BarEmphasis | undefined;
}

export function SaveBranchButton(props: PressedButtonProps) {
  return <WorkButton {...props} label="Save as branch" workingLabel="Saving…" />;
}

export function CreatePullRequestButton(props: PressedButtonProps) {
  return <WorkButton {...props} label="Create pull request" workingLabel="Creating pull request…" />;
}

/** Fix it, for a design that crashes when it opens or doesn't build: one agent run to fix it. */
export function FixButton({ readiness, onPress }: PressedButtonProps) {
  const tip = readTip(readiness);
  return (
    <Tooltip content={tip}>
      <Button
        aria-disabled={readiness.kind !== "ready" || undefined}
        onClick={onPress}
        className={BAR_BUTTON}
      >
        {readiness.kind === "working" && <LoaderCircle aria-hidden className="animate-spin" />}
        {readiness.kind === "working" ? "Starting…" : "Fix it"}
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

/** View pull request ↗: opens the variant's pull request on GitHub, in a new tab that can't reach this page. */
export function ViewPullRequestLink({
  url,
  emphasis = "default",
}: {
  readonly url: string;
  readonly emphasis?: BarEmphasis;
}) {
  return (
    <a
      {...MAIN_BUTTON}
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(buttonVariants({ variant: emphasis }), BAR_BUTTON)}
    >
      View pull request ↗
    </a>
  );
}
