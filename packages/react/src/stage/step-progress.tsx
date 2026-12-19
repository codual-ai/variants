import { useEffect, useState } from "react";
import type { PreviewStep } from "../types.js";
import { cn } from "../ui/cn.js";

const TICK_MS = 1_000;
const ALMOST_DONE_MS = 5_000;
/** How far past its estimate a step goes before it counts as slow. */
const GRACE_MS = 5_000;
const MS_PER_MINUTE = 60_000;

const STEP_LABELS: Readonly<Record<PreviewStep["name"], string>> = {
  waiting: "Finishing another preview",
  starting: "Starting the simulator",
  building: "Building your app",
  preparing: "Preparing the preview",
  opening: "Opening your app",
  writing: "Writing sample data",
  drawing: "Drawing the preview",
};

/** What's being done for a preview, in a few words: "Building your app". */
export const stepLabel = ({ name }: PreviewStep): string => STEP_LABELS[name];

/** How far along a step is, by how long it usually takes: a share, and about how long is left, in words. */
export type StepEstimate =
  | { readonly kind: "unknown" }
  | { readonly kind: "estimated"; readonly share: number; readonly timeLeft: string }
  | { readonly kind: "overdue" };

export function estimateStep({ startedAt, expectedMs }: PreviewStep, now: number): StepEstimate {
  if (expectedMs === undefined) return { kind: "unknown" };
  const passed = Math.max(0, now - startedAt);
  if (passed > expectedMs + GRACE_MS) return { kind: "overdue" };
  return {
    kind: "estimated",
    share: Math.min(1, passed / expectedMs),
    timeLeft: sayTimeLeft(expectedMs - passed),
  };
}

/** "About 30 seconds left", rounded up to 5 seconds, or to minutes from a minute on. */
function sayTimeLeft(ms: number): string {
  if (ms <= ALMOST_DONE_MS) return "Almost done";
  const seconds = Math.ceil(ms / ALMOST_DONE_MS) * (ALMOST_DONE_MS / 1_000);
  if (seconds < 60) return `About ${seconds} seconds left`;
  const minutes = Math.ceil(ms / MS_PER_MINUTE);
  return minutes === 1 ? "About a minute left" : `About ${minutes} minutes left`;
}

interface StepProgressProps {
  readonly step: PreviewStep;
  /** The preview's place in line, said instead of how long is left. */
  readonly place: string | undefined;
}

/** The step a preview is at, a bar that fills as it goes, and about how long is left or its place in line. */
export function StepProgress({ step, place }: StepProgressProps) {
  const estimate = estimateStep(step, useNow());
  const percent = estimate.kind === "estimated" ? Math.round(estimate.share * 100) : undefined;
  return (
    <>
      <span>{stepLabel(step)}</span>
      <div
        role="progressbar"
        aria-label={stepLabel(step)}
        aria-valuenow={percent}
        className="my-1 h-1 w-40 max-w-full overflow-hidden rounded-full bg-border"
      >
        <div
          className={cn(
            "h-full rounded-full bg-foreground transition-[width] duration-1000 ease-linear motion-reduce:transition-none",
            // With nothing to go by, a full bar that breathes rather than one that says how far it is.
            percent === undefined && "w-full animate-pulse opacity-40 motion-reduce:animate-none",
          )}
          style={percent === undefined ? undefined : { width: `${percent}%` }}
        />
      </div>
      <span className="text-variants-meta text-balance tabular-nums">
        {place ?? sayEstimate(step, estimate)}
      </span>
    </>
  );
}

function sayEstimate({ name }: PreviewStep, estimate: StepEstimate): string {
  switch (estimate.kind) {
    case "estimated":
      return estimate.timeLeft;
    case "overdue":
      return "Taking longer than usual";
    case "unknown":
      return name === "building" ? "The first build usually takes a few minutes" : "";
  }
}

/** The time now, each second. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, []);
  return now;
}
