import { Button } from "../ui/button.js";
import { LINK } from "../ui/link.js";
import type { PreviewStatus } from "../variant-state.js";
import { StatusIcon, statusLine, useIsSlowPreview } from "./preview-placeholder.js";

interface PreviewFailureProps {
  readonly status: PreviewStatus;
  /** Where the variant's code changes can be read. */
  readonly diffUrl: string | undefined;
  /** Draws it again, once the simulator failed it every time or it crashed; absent otherwise. */
  readonly onLoadAgain: (() => void) | undefined;
}

/**
 * Why the preview couldn't be drawn, or that the agent is fixing its crash; the crash in the app's words if it crashed;
 * and where its code changes are.
 */
export function PreviewFailure({ status, diffUrl, onLoadAgain }: PreviewFailureProps) {
  if (status.kind !== "failed" && status.kind !== "fixing") return null;
  return (
    <>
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
      {status.crash !== undefined && (
        <pre className="rounded-md bg-muted px-2 py-1.5 font-mono text-variants-caption whitespace-pre-wrap wrap-anywhere text-muted-foreground">
          {status.crash}
        </pre>
      )}
    </>
  );
}

/** The line under the phone while its preview is on the way: none once it is ready, failed or being fixed, said above. */
export function PreviewProgress({ status }: { readonly status: PreviewStatus }) {
  const isSlow = useIsSlowPreview(status);
  if (status.kind === "ready" || status.kind === "failed" || status.kind === "fixing") return null;
  return (
    <p className="flex items-center justify-center gap-1.5 text-center text-variants-meta text-muted-foreground">
      <StatusIcon status={status} className="size-3.5 shrink-0" />
      {statusLine(status, isSlow)}
    </p>
  );
}
