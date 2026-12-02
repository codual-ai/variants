import { Button } from "../ui/button.js";
import { LINK } from "../ui/link.js";
import type { PreviewStatus } from "../variant-state.js";
import { StatusIcon, statusLine, useIsSlowPreview } from "./preview-placeholder.js";

interface PreviewFailureProps {
  readonly status: PreviewStatus;
  /** Where the variant's code changes can be read. */
  readonly diffUrl: string | undefined;
  /** Draws it again, once the simulator failed it every time; absent otherwise. */
  readonly onLoadAgain: (() => void) | undefined;
}

/** Why the preview couldn't be drawn, and where its code changes are; nothing unless it failed. */
export function PreviewFailure({ status, diffUrl, onLoadAgain }: PreviewFailureProps) {
  if (status.kind !== "failed") return null;
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-variants-meta wrap-anywhere text-muted-foreground">
      <span className="inline-flex items-center gap-1.5">
        <StatusIcon status={status} className="size-3.5 shrink-0" />
        {statusLine(status, false)}
      </span>
      {onLoadAgain !== undefined && (
        <Button variant="outline" size="xs" onClick={onLoadAgain}>
          Load again
        </Button>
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
