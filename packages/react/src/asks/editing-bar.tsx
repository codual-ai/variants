import { Pencil } from "lucide-react";
import { Button } from "../ui/button.js";

/** The round being edited in the ask box, and how to stop editing it. */
export interface EditingControl {
  /** "Editing Round 1.1 · from Warm glow table". */
  readonly label: string;
  /** What of the round couldn't be put back as it was. */
  readonly notes: readonly string[];
  /** Puts the box back as it was before; Escape does too. */
  readonly onCancel: () => void;
}

/** The slim bar above the ask box while a round is loaded into it: "Editing Round 1.1 · from Warm glow table · Cancel". */
export function EditingBar({ label, notes, onCancel }: EditingControl) {
  return (
    <section
      aria-label="Editing a round"
      className="mb-2 flex min-h-9 flex-wrap items-center gap-x-2 rounded-lg border border-border bg-background py-1 pr-1 pl-3 text-variants-meta text-muted-foreground shadow-variants-sm"
    >
      <Pencil aria-hidden className="size-3.5 shrink-0" />
      <span className="min-w-0 flex-1 truncate text-foreground">{label}</span>
      {notes.map((note) => (
        <span key={note} className="basis-full">
          {note}
        </span>
      ))}
      <Button variant="ghost" size="xs" onClick={onCancel} className="ml-auto shrink-0">
        Cancel
      </Button>
    </section>
  );
}
