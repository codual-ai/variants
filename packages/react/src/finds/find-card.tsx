import { MAX_REFERENCES } from "@codual/variants-core/browser";
import { ExternalLink, Heart, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useState } from "react";
import { hostOf } from "../asks/references.js";
import type { ShownFind } from "../types.js";
import { Button, FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { Tooltip } from "../ui/tooltip.js";

/** Whether a find is out of the ask, its picture on its way there, or in it. */
export type FindStatus = "absent" | "saving" | "added";

export interface FindState {
  readonly status: FindStatus;
  /** Whether the ask has no room for another reference. */
  readonly isFull: boolean;
  /** Adds the find to the ask as a reference, or takes it out. */
  readonly onToggle: () => void;
}

/** The find's picture at its own shape, or a title card when it has none or it doesn't load. */
function FindPicture({ find, className }: { readonly find: ShownFind; readonly className?: string }) {
  const [isBroken, setBroken] = useState(false);
  if (find.image === undefined || isBroken) {
    return (
      <span
        aria-hidden
        className={cn(
          "flex aspect-[4/3] w-full items-end bg-muted p-4 text-base leading-snug font-semibold text-muted-foreground",
          className,
        )}
      >
        <span className="line-clamp-3">{find.title}</span>
      </span>
    );
  }
  return (
    <img
      src={find.image}
      alt=""
      onError={() => setBroken(true)}
      className={cn("block h-auto w-full bg-muted", className)}
    />
  );
}

function SourceLink({ find, className }: { readonly find: ShownFind; readonly className?: string }) {
  return (
    <a
      href={find.url}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "inline-flex min-w-0 items-center gap-1 rounded text-xs hover:underline",
        FOCUS_RING,
        className,
      )}
    >
      <span className="truncate">{hostOf(find.url)}</span>
      <ExternalLink aria-hidden className="size-3 shrink-0" />
    </a>
  );
}

/** ♥ adds the find to the ask, or takes it out; with the ask full, it says why it can't. */
function FindHeart({
  find,
  state,
  withLabel,
}: {
  readonly find: ShownFind;
  readonly state: FindState;
  readonly withLabel?: boolean;
}) {
  const isPressed = state.status !== "absent";
  const isSaving = state.status === "saving";
  const isBlocked = state.isFull && !isPressed;
  const isInert = isBlocked || isSaving;
  const heart = (
    <Button
      variant={withLabel ? "outline" : "secondary"}
      size={withLabel ? "sm" : "icon-sm"}
      aria-label={withLabel ? undefined : `Add ${find.title} as a reference`}
      aria-pressed={isPressed}
      // Not `disabled`, so it can still be focused and hovered to show why.
      aria-disabled={isInert || undefined}
      aria-busy={isSaving || undefined}
      onClick={() => {
        if (!isInert) state.onToggle();
      }}
      className={cn(
        "aria-disabled:cursor-default aria-disabled:opacity-60 aria-pressed:text-foreground",
        !withLabel && "rounded-full shadow-variants-sm",
      )}
    >
      <Heart aria-hidden className={cn(isPressed && "fill-current")} />
      {withLabel && "Add as a reference"}
    </Button>
  );
  if (!isBlocked) return heart;
  return (
    <Tooltip content={`An ask takes up to ${MAX_REFERENCES} references. Remove one to add this.`}>
      {heart}
    </Tooltip>
  );
}

/** The larger preview a card opens: the picture, what's worth borrowing, its source and ♥. */
function FindPreview({ find, state }: { readonly find: ShownFind; readonly state: FindState }) {
  return (
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-40 bg-black/50" />
      <Dialog.Content
        // Escape closes only the preview, not the gallery behind it.
        onKeyDown={(event) => {
          if (event.key === "Escape") event.stopPropagation();
        }}
        className="fixed top-1/2 left-1/2 z-50 grid max-h-[90dvh] w-[min(760px,calc(100vw-2rem))] -translate-1/2 overflow-y-auto rounded-xl border border-border bg-background text-foreground shadow-variants-lg outline-none"
      >
        <div className="grid place-items-center bg-muted">
          <FindPicture find={find} className="max-h-[60dvh] w-auto max-w-full object-contain" />
        </div>
        <div className="grid gap-2 p-5">
          <Dialog.Title className="text-base font-semibold">{find.title}</Dialog.Title>
          <Dialog.Description className="text-sm leading-normal text-muted-foreground">
            {find.why}
          </Dialog.Description>
          <div className="flex items-center justify-between gap-3 pt-2">
            <SourceLink find={find} className="text-muted-foreground hover:text-foreground" />
            <FindHeart find={find} state={state} withLabel />
          </div>
        </div>
        <Dialog.Close asChild>
          <Button
            variant="secondary"
            size="icon-sm"
            aria-label="Close preview"
            className="absolute top-3 right-3"
          >
            <X aria-hidden />
          </Button>
        </Dialog.Close>
      </Dialog.Content>
    </Dialog.Portal>
  );
}

const REVEAL =
  "opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100";

/**
 * One find on the board: its picture first, with its source and ♥ on hover or focus (always on touch). Clicking it
 * opens a larger preview with what's worth borrowing.
 */
export function FindCard({ find, state }: { readonly find: ShownFind; readonly state: FindState }) {
  return (
    <li className="group relative mb-4 break-inside-avoid overflow-hidden rounded-xl border border-border bg-background">
      <Dialog.Root>
        <Dialog.Trigger className={cn("block w-full cursor-zoom-in text-left", FOCUS_RING)}>
          <FindPicture find={find} />
          <span className="sr-only">{find.title}</span>
        </Dialog.Trigger>
        <FindPreview find={find} state={state} />
      </Dialog.Root>
      <div
        className={cn(
          "pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-linear-to-t from-black/60 to-transparent p-2 pt-8",
          REVEAL,
          state.status !== "absent" && "opacity-100",
        )}
      >
        <SourceLink find={find} className="pointer-events-auto text-white" />
        <span className="pointer-events-auto">
          <FindHeart find={find} state={state} />
        </span>
      </div>
    </li>
  );
}
