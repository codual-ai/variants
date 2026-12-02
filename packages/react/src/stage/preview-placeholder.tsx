import { Clock, ImageOff, LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "../ui/cn.js";
import { isBusy, type PreviewStatus, SLOW_PREVIEW_SECONDS } from "../variant-state.js";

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
      return "Preview on the way";
    case "blocked":
      return "Simulator busy";
    case "failed":
      return "No preview";
    case "ready":
      return "";
  }
}

/** The line above or below the phone, which says a little more than the card: why it waits, or why it failed. */
export function statusLine(status: PreviewStatus, isSlow: boolean): string {
  if (status.kind === "drawing" && isSlow) return "Taking longer than usual";
  if (status.kind === "blocked") return `Waiting for the simulator: ${status.reason}`;
  if (status.kind === "failed" && status.reason !== "") return `No preview: ${status.reason}`;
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
  /** A tree card's small picture, or the big phone. */
  readonly size: "card" | "phone";
  /** Whether it says its status in words; a failed card leaves room for Load again, and its name says it. */
  readonly showsLabel?: boolean;
}

/** What a screen with no picture shows inside its phone: a quiet canvas with its status in words. */
export function PreviewPlaceholder({ status, size, showsLabel = true }: PreviewPlaceholderProps) {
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
      {showsLabel && <span className="text-balance">{statusLabel(status)}</span>}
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
