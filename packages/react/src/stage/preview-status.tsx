import { LINK } from "../ui/link.js";
import type { PreviewStatus } from "../variant-state.js";
import { StatusIcon, statusLine, useIsSlowPreview } from "./preview-placeholder.js";

interface PreviewFailureProps {
  readonly status: PreviewStatus;
  /** Draws the preview again; without it, there is no "Load again". */
  readonly onRetry: (() => void) | undefined;
  /** Where the variant's code changes can be read. */
  readonly diffUrl: string | undefined;
}

/** Why the preview couldn't be drawn, and what to do about it; nothing unless it failed. */
export function PreviewFailure({ status, onRetry, diffUrl }: PreviewFailureProps) {
  if (status.kind !== "failed") return null;
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-variants-meta wrap-anywhere text-muted-foreground">
      <span className="inline-flex items-center gap-1.5">
        <StatusIcon status={status} className="size-3.5 shrink-0" />
        {statusLine(status, false)}
      </span>
      {onRetry !== undefined && (
        <button type="button" onClick={onRetry} className={LINK}>
          Load again
        </button>
      )}
      {diffUrl !== undefined && (
        <a href={diffUrl} target="_blank" rel="noreferrer" className={LINK}>
          See code changes
        </a>
      )}
    </p>
  );
}

/** The line under the phone while its preview is on the way: none once it is ready, or failed, which is said above. */
export function PreviewProgress({ status }: { readonly status: PreviewStatus }) {
  const isSlow = useIsSlowPreview(status);
  if (status.kind === "ready" || status.kind === "failed") return null;
  return (
    <p className="flex items-center justify-center gap-1.5 text-center text-variants-meta text-muted-foreground">
      <StatusIcon status={status} className="size-3.5 shrink-0" />
      {statusLine(status, isSlow)}
    </p>
  );
}
