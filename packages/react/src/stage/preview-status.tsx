import { Button } from "../ui/button.js";
import { LINK } from "../ui/link.js";
import { COPY_RESULT, useCopy } from "../ui/use-copy.js";
import type { PreviewStatus } from "../variant-state.js";
import { StatusIcon, statusLine, useIsSlowPreview } from "./preview-placeholder.js";

interface PreviewFailureProps {
  readonly status: PreviewStatus;
  /** Where the variant's code changes can be read. */
  readonly diffUrl: string | undefined;
  /** Draws it again, once the simulator failed it every time; absent otherwise. */
  readonly onLoadAgain: (() => void) | undefined;
}

/**
 * Why the preview couldn't be drawn, or that the agent is fixing it; the error in the tool's own words, to copy when
 * it's in the user's app; and where its code changes are.
 */
export function PreviewFailure({ status, diffUrl, onLoadAgain }: PreviewFailureProps) {
  if (status.kind !== "failed" && status.kind !== "fixing") return null;
  const isInApp = status.kind === "failed" && status.brokenIn === "app";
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
        {isInApp && status.error !== undefined && <CopyErrorButton error={status.error} />}
        {diffUrl !== undefined && !isInApp && (
          <a href={diffUrl} target="_blank" rel="noreferrer" className={LINK}>
            See code changes
          </a>
        )}
      </p>
      {status.error !== undefined && (
        // Focusable, so the keyboard can scroll a long one.
        <pre
          // biome-ignore lint/a11y/noNoninteractiveTabindex: it scrolls.
          tabIndex={0}
          className="mt-1 max-h-24 overflow-y-auto rounded-md bg-muted px-2 py-1.5 font-mono text-variants-caption whitespace-pre-wrap wrap-anywhere text-muted-foreground"
        >
          {status.error}
        </pre>
      )}
    </>
  );
}

/** Copies an error in the user's own app, to fix it there. */
function CopyErrorButton({ error }: { readonly error: string }) {
  const { state, copy } = useCopy(error);
  return (
    <Button variant="outline" size="xs" onClick={copy}>
      <span aria-live="polite">{COPY_RESULT[state] || "Copy error"}</span>
    </Button>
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
