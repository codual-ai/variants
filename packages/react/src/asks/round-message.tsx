import { Link, Pencil, RotateCw } from "lucide-react";
import type { ReactNode } from "react";
import { quoted } from "../ask-rounds.js";
import type { ShownReference } from "../types.js";
import { Button } from "../ui/button.js";
import { Tooltip } from "../ui/tooltip.js";
import { hostOf } from "./references.js";

/** A round's Retry and Edit, as its message offers them. */
export interface RoundActions {
  /** Why Retry and Edit are off: an ask is running; `null` when they're on. */
  readonly off: string | null;
  /** What Retry and Edit can't repeat exactly: images that weren't saved, or a count Explore no longer makes. */
  readonly notes: readonly string[];
  readonly onRetry: () => void;
  readonly onEdit: () => void;
}

interface RoundMessageProps {
  /** "Round 1.1". */
  readonly round: string;
  readonly text: string;
  readonly isTyped: boolean;
  /** Absent for a round made before references were kept. */
  readonly references: readonly ShownReference[] | undefined;
  /** The name of the variant it grew from. */
  readonly from: string;
  /** Why it came back short, or `null`. */
  readonly ended: string | null;
  readonly actions: RoundActions;
}

/** The ask that made the variant on the phone, as a message: its words, its references and where it grew from. */
export function RoundMessage({ round, text, isTyped, references, from, ended, actions }: RoundMessageProps) {
  return (
    <section
      aria-label={`${round} ask`}
      className="flex flex-col gap-2 rounded-lg border border-border bg-background p-3 text-variants-meta text-muted-foreground"
    >
      <div className="flex min-h-7 items-center gap-1">
        <span className="flex-1 font-medium text-foreground">{round}</span>
        <span className="flex gap-1">
          <ActionButton label="Retry" off={actions.off} onClick={actions.onRetry}>
            <RotateCw aria-hidden />
          </ActionButton>
          <ActionButton label="Edit" off={actions.off} onClick={actions.onEdit}>
            <Pencil aria-hidden />
          </ActionButton>
        </span>
      </div>
      <p className="text-variants-body text-foreground">{quoted(text, isTyped)}</p>
      {references !== undefined && references.length > 0 && <SentReferences references={references} />}
      <p>from {from}</p>
      {actions.notes.map((note) => (
        <p key={note}>{note}</p>
      ))}
      {ended !== null && <p>{ended}</p>}
    </section>
  );
}

/** Retry or Edit: the same element whether on or off, so focus stays on it; off says why on hover or focus. */
function ActionButton({
  label,
  off,
  onClick,
  children,
}: {
  readonly label: string;
  readonly off: string | null;
  readonly onClick: () => void;
  readonly children: ReactNode;
}) {
  return (
    <Tooltip content={off}>
      <Button
        variant="ghost"
        size="xs"
        aria-disabled={off !== null || undefined}
        onClick={() => off === null && onClick()}
        className="font-normal"
      >
        {children}
        {label}
      </Button>
    </Tooltip>
  );
}

/** The round's references: images as small pictures, links as chips with their site's name. */
function SentReferences({ references }: { readonly references: readonly ShownReference[] }) {
  return (
    <ul aria-label="References sent" className="flex flex-wrap gap-1.5">
      {references.map((reference, index) => (
        // Two references can be the same picture, so their place is what tells them apart.
        // biome-ignore lint/suspicious/noArrayIndexKey: a round's references never change.
        <li key={index}>
          {reference.kind === "image" ? (
            <img
              src={reference.src}
              alt={`Reference ${index + 1}`}
              className="size-10 rounded border border-border object-cover"
            />
          ) : (
            <a
              href={reference.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-muted px-2 hover:text-foreground"
            >
              <Link aria-hidden className="size-3.5" />
              {hostOf(reference.url)}
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}
