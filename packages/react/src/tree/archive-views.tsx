import { Check as CheckIcon, Minus } from "lucide-react";
import { type RefObject, useEffect, useRef } from "react";
import { Button, FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import type { Check } from "./archive-choice.js";
import { nameOf, type TreeData } from "./tree-data.js";
import type { Archive } from "./use-archive.js";

type ButtonRef = RefObject<HTMLButtonElement | null>;

/** Takes the keyboard as the header changes to this, and gives it to `returnTo` as it changes back. */
function useHeaderFocus(returnTo: ButtonRef) {
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    first.current?.focus();
    return () => {
      if (document.activeElement === document.body) returnTo.current?.focus();
    };
  }, [returnTo]);
  return first;
}

/** In the panel's header while choosing: Select all, how many are chosen, Cancel and Archive. */
export function ChoosingHeader({
  archive,
  returnTo,
}: {
  readonly archive: Archive;
  readonly returnTo: ButtonRef;
}) {
  const count = archive.chosen.size;
  const selectAll = useHeaderFocus(returnTo);
  return (
    <>
      {/* biome-ignore lint/a11y/useSemanticElements: a native box can't look like the rows' boxes */}
      <button
        ref={selectAll}
        type="button"
        role="checkbox"
        aria-checked={archive.allCheck}
        onClick={archive.pressAll}
        className={cn(
          "flex min-h-6 cursor-pointer items-center gap-2 rounded px-1 hover:bg-accent",
          FOCUS_RING,
        )}
      >
        <CheckBox check={archive.allCheck} />
        Select all
      </button>
      <span aria-live="polite" className="text-variants-meta whitespace-nowrap text-muted-foreground">
        {count} selected
      </span>
      <span className="ml-auto flex gap-2">
        <Button variant="outline" size="xs" onClick={archive.close}>
          Cancel
        </Button>
        <Button size="xs" disabled={count === 0 || archive.isSaving} onClick={archive.archive}>
          Archive {count > 0 && count}
        </Button>
      </span>
    </>
  );
}

const NOTE = "shrink-0 border-b border-border px-4 py-1.5 text-variants-meta";

/** Over the rounds: that a chosen design is in your code, and why a change wasn't saved. */
export function ArchiveNotes({ data, archive }: { readonly data: TreeData; readonly archive: Archive }) {
  const { used, outline } = data;
  const isUsedChosen = used !== null && archive.chosen.has(outline.roundOf.get(used) ?? "");
  return (
    <>
      {isUsedChosen && (
        <p className={NOTE}>{nameOf(data, used)} is in your code. Archiving it leaves your code as it is.</p>
      )}
      {archive.failure !== null && (
        <p role="alert" className={NOTE}>
          {archive.failure}
        </p>
      )}
    </>
  );
}

/** A check box's look; the control it's in says its state. */
export function CheckBox({ check }: { readonly check: Check }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-4 shrink-0 place-items-center rounded-sm border border-input",
        check !== "false" && "border-foreground bg-foreground text-background",
      )}
    >
      {check === "true" && <CheckIcon className="size-3" strokeWidth={3} />}
      {check === "mixed" && <Minus className="size-3" strokeWidth={3} />}
    </span>
  );
}
