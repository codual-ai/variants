import { Clock, ImageOff, LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";
import type { SelfFix } from "../types.js";
import { cn } from "../ui/cn.js";
import { isBusy, type PreviewStatus, SLOW_PREVIEW_SECONDS } from "../variant-state.js";
import { stepLabel } from "./step-progress.js";

const MS_PER_SECOND = 1000;
const ORDINALS = ["", "", "2nd", "3rd"];
const ordinal = (position: number) => ORDINALS[position] ?? `${position}th`;

/** The few words a card or the phone says about a preview that isn't ready: "Preview on the way". */
export function statusLabel(status: PreviewStatus): string {
  switch (status.kind) {
    case "drafting":
      return "Drafting…";
    case "waiting":
      return status.position > 1 ? `Preview in line · ${ordinal(status.position)}` : "Preview in line";
    case "drawing":
      return status.step === undefined ? "Preview on the way" : stepLabel(status.step);
    case "writing":
      return "Writing sample data";
    case "blocked":
      return "Simulator busy";
    case "fixing":
      return "Fixing";
    case "failed":
      return status.fix === undefined ? "No preview" : FIX_LABELS[status.fix];
    case "ready":
      return "";
  }
}

const FIX_LABELS = { gaveUp: "Couldn't fix it", stoppedWorking: "Stopped working" } as const;
const FIXING_LINE = "Fixing this design… The agent has the error and is fixing its own code.";
const FIX_LINES = {
  gaveUp: "Couldn't fix this design. The agent tried, and it still has this error.",
  stoppedWorking:
    "This design stopped working. It crashes when it opens now. Fix it starts a new agent run to repair it.",
} as const;

/** The quiet line under the why of a design the agent fixed, saying where it's kept without the fix, if anywhere. */
export function sayFixed(selfFix: Extract<SelfFix, { kind: "fixed" }>): string {
  const kept = selfFix.unfixedCopy;
  if (kept === undefined) return "Fixed by the agent.";
  if (kept.kind === "pullRequest") return "Fixed here. Its pull request doesn't have the fix yet.";
  return `Fixed here. Its saved branch ${kept.branch} doesn't have the fix yet.`;
}

/**
 * The line above or inside the phone, which says a little more than the card: why it waits, why it failed, or what
 * the agent is doing about it.
 */
export function statusLine(status: PreviewStatus, isSlow: boolean): string {
  if (status.kind === "fixing") return FIXING_LINE;
  if (status.kind === "failed" && status.fix !== undefined) return FIX_LINES[status.fix];
  if (status.kind === "drawing" && isSlow) return "Taking longer than usual";
  if (status.kind === "blocked") return `Waiting for the simulator: ${status.reason}`;
  if (status.kind === "failed" && status.reason !== "") return `No preview. ${status.reason}`;
  return statusLabel(status);
}

/** Whether a preview has been drawing longer than usual, set by one timer rather than a ticking clock. */
export function useIsSlowPreview(status: PreviewStatus): boolean {
  const startedAt = status.kind === "drawing" ? status.startedAt : undefined;
  const [slowSince, setSlowSince] = useState<number>();
  useEffect(() => {
    if (startedAt === undefined) return;
    const wait = Math.max(0, startedAt + SLOW_PREVIEW_SECONDS * MS_PER_SECOND - Date.now());
    const timer = setTimeout(() => setSlowSince(startedAt), wait);
    return () => clearTimeout(timer);
  }, [startedAt]);
  return startedAt !== undefined && slowSince === startedAt;
}

interface PreviewPlaceholderProps {
  readonly status: PreviewStatus;
  /** A small card's picture, or one big enough for the phone's words. */
  readonly size: "card" | "phone";
}

/** What a card with no picture shows in its place: a quiet canvas with its status in words. */
export function PreviewPlaceholder({ status, size }: PreviewPlaceholderProps) {
  const isCard = size === "card";
  return (
    <div
      aria-hidden
      className={cn(
        "flex size-full flex-col items-center justify-center gap-2 bg-muted px-2 text-center text-muted-foreground",
        isCard ? "text-variants-caption" : "text-variants-body",
      )}
    >
      <StatusIcon status={status} className={isCard ? "size-4" : "size-6"} />
      <span className="text-balance">{statusLabel(status)}</span>
    </div>
  );
}

/**
 * A spinner while something is happening (a still dot when motion is reduced), a clock while it waits its turn or
 * for the simulator, an icon when it failed.
 */
export function StatusIcon({
  status,
  className,
}: {
  readonly status: PreviewStatus;
  readonly className?: string;
}) {
  if (status.kind === "failed") return <ImageOff aria-hidden className={className} />;
  if (status.kind === "waiting" || status.kind === "blocked")
    return <Clock aria-hidden className={className} />;
  if (!isBusy(status)) return null;
  return (
    <>
      <LoaderCircle aria-hidden className={cn("animate-spin motion-reduce:hidden", className)} />
      <span aria-hidden className="hidden size-2 rounded-full bg-current motion-reduce:inline-block" />
    </>
  );
}
