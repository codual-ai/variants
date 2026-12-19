import { Button } from "../ui/button.js";
import { LINK } from "../ui/link.js";
import { COPY_RESULT, useCopy } from "../ui/use-copy.js";
import { isAppBroken, type PreviewStatus } from "../variant-state.js";
import { StatusIcon, statusLabel, statusLine, useIsSlowPreview } from "./preview-placeholder.js";
import { StepProgress } from "./step-progress.js";

interface PreviewFailureProps {
  readonly status: PreviewStatus;
  /** Where the variant's code changes can be read. */
  readonly diffUrl: string | undefined;
  /** Draws it again, once the simulator failed it every time; absent otherwise. */
  readonly onLoadAgain: (() => void) | undefined;
  /** Builds the user's app again, offered here when the app is why there's no preview; absent when it can't be. */
  readonly onRebuildApp: (() => void) | undefined;
}

/**
 * Why the preview couldn't be drawn, or that the agent is fixing it; the error in the tool's own words, to copy when
 * it's in the user's app; and where its code changes are.
 */
export function PreviewFailure({ status, diffUrl, onLoadAgain, onRebuildApp }: PreviewFailureProps) {
  if (status.kind !== "failed" && status.kind !== "fixing") return null;
  const isInApp = isAppBroken(status);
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
        {isInApp && onRebuildApp !== undefined && (
          <Button variant="outline" size="xs" onClick={onRebuildApp}>
            Rebuild app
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

/**
 * What the phone says while it has no picture: the step its preview is at and about how long is left, or why it waits.
 * Why one failed, or is being fixed, is said above the phone.
 */
export function PhoneStatus({ status }: { readonly status: PreviewStatus }) {
  const isSlow = useIsSlowPreview(status);
  const step = "step" in status ? status.step : undefined;
  const place = status.kind === "waiting" && status.position > 1 ? statusLabel(status) : undefined;
  const isSaidAbove = status.kind === "failed" || status.kind === "fixing";
  return (
    <div className="flex size-full flex-col items-center justify-center gap-2 bg-muted px-6 text-center text-variants-body text-muted-foreground">
      {step === undefined ? (
        <>
          <StatusIcon status={status} className="size-6" />
          <span className="text-balance">
            {isSaidAbove ? statusLabel(status) : statusLine(status, isSlow)}
          </span>
        </>
      ) : (
        <StepProgress step={step} place={place} />
      )}
    </div>
  );
}
