import { Check as CheckIcon, Minus } from "lucide-react";
import { type RefObject, useEffect, useRef } from "react";
import { roundLabel } from "../ask-rounds.js";
import { Button, FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import type { Check } from "./archive-choice.js";
import { nameOf, roundTitle, type TreeData } from "./tree-data.js";
import type { Archive } from "./use-archive.js";

type ButtonRef = RefObject<HTMLButtonElement | null>;

/**
 * Takes the keyboard as the header changes to this, and gives it to `returnTo` as it changes back, or to `orElse` when
 * that isn't there.
 */
function useHeaderFocus(returnTo: ButtonRef, orElse?: ButtonRef) {
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    first.current?.focus();
    return () => {
      if (document.activeElement === document.body) (returnTo.current ?? orElse?.current)?.focus();
    };
  }, [returnTo, orElse]);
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

/** In the panel's header over the archived rounds: Restore all, and back. */
export function ArchivedHeader({
  archive,
  returnTo,
}: {
  readonly archive: Archive;
  readonly returnTo: ButtonRef;
}) {
  const back = useHeaderFocus(archive.opener, returnTo);
  return (
    <>
      <span className="font-semibold">Archived</span>
      <span className="ml-auto flex gap-2">
        <Button variant="outline" size="xs" disabled={archive.isSaving} onClick={archive.restoreAll}>
          Restore all
        </Button>
        <Button ref={back} variant="outline" size="xs" onClick={archive.close}>
          Back to Variants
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

/** The archived rounds, in the rounds' place, each with Restore. */
export function ArchivedList({ data, archive }: { readonly data: TreeData; readonly archive: Archive }) {
  const { archived, isSaving } = archive;
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  // The round whose Restore was pressed, and the row that takes the keyboard once it's gone.
  const pressed = useRef<{ readonly round: string; readonly next: string | undefined } | null>(null);
  useEffect(() => {
    const was = pressed.current;
    if (isSaving || was === null) return;
    pressed.current = null;
    const isGone = !archived.some(({ id }) => id === was.round);
    if (isGone && was.next !== undefined) buttons.current.get(was.next)?.focus();
  }, [isSaving, archived]);
  const restore = (round: string) => {
    const going = new Set(archive.restoredWith(round));
    const staying = archived.map(({ id }) => id).filter((id) => !going.has(id));
    const after = archived.findIndex(({ id }) => id === round);
    const later = archived.slice(after).find(({ id }) => !going.has(id))?.id;
    pressed.current = { round, next: later ?? staying.at(-1) };
    archive.restore(round);
  };
  return (
    <ul aria-label="Archived rounds" className="size-full overflow-auto p-2 text-variants-body">
      {archived.length === 0 && (
        <li className="px-2 py-1 text-variants-meta text-muted-foreground">Nothing archived.</li>
      )}
      {archived.map((ask) => (
        <li key={ask.id} className="flex items-center gap-1.5 rounded-lg px-2 py-1 hover:bg-accent">
          <span className="min-w-5.5 rounded-[5px] border border-border px-1.5 text-center text-variants-caption text-muted-foreground tabular-nums">
            {ask.place.number}
          </span>
          <span className="min-w-0 flex-1 truncate">{roundTitle(data, ask)}</span>
          <Button
            variant="outline"
            size="xs"
            ref={(button) => {
              if (button === null) buttons.current.delete(ask.id);
              else buttons.current.set(ask.id, button);
            }}
            aria-label={`Restore ${roundLabel(ask)}`}
            disabled={isSaving}
            onClick={() => restore(ask.id)}
          >
            Restore
          </Button>
        </li>
      ))}
    </ul>
  );
}

/** "Archived (3)" at the end of the rounds: shows the archived ones. */
export function ArchivedButton({ archive }: { readonly archive: Archive }) {
  if (archive.mode !== "list" || archive.archived.length === 0) return null;
  return (
    <Button
      ref={archive.opener}
      variant="ghost"
      size="xs"
      onClick={archive.showArchived}
      className="mt-1 font-normal"
    >
      Archived ({archive.archived.length})
    </Button>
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
