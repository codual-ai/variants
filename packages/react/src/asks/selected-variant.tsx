import type { Platform, Variant } from "@variance/core/browser";
import { Check, CircleCheck, Ellipsis } from "lucide-react";
import { useEffect, useState } from "react";
import type { Refinement } from "../keep.js";
import { Phone } from "../stage/phone.js";
import type { Mode, VariantDetails } from "../types.js";
import { Button } from "../ui/button.js";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu.js";
import { PLATFORM_LABELS, variantState } from "../variant-state.js";

export interface SelectedVariantProps {
  readonly variant: Variant;
  readonly details: VariantDetails | undefined;
  readonly platform: Platform;
  readonly mode: Mode;
  /** Its round and place, such as "2.1", or "Refine". */
  readonly number: string;
  readonly parentName: string;
  /** What its ask promised to leave alone, such as "Your text, colors and journey are unchanged". */
  readonly receipt: string | null;
  readonly isCurrent: boolean;
  readonly onUse: () => void;
  readonly onPick: () => void;
  readonly onRefine: (refinement: Refinement) => void;
}

/** The previewed variant above the ask box, with what to do next: use it, pick it, or ask for more like it. */
export function SelectedVariant(props: SelectedVariantProps) {
  const {
    variant,
    details,
    platform,
    mode,
    number,
    parentName,
    receipt,
    isCurrent,
    onUse,
    onPick,
    onRefine,
  } = props;
  const state = variantState(variant, details);
  const name = details?.name ?? variant.id;
  return (
    <section
      aria-label="Selected variant"
      className="grid grid-cols-[22px_minmax(0,1fr)] gap-x-[9px] gap-y-1.5 border-b border-border bg-muted px-[9px] py-2.5"
    >
      <span className="row-span-2 pt-px">
        <Phone
          platform={platform}
          image={details?.screens[platform]?.[0]?.image ?? null}
          height="44px"
          alt=""
        />
      </span>
      <div className="flex h-5 min-w-0 items-center gap-[7px]">
        <b className="text-[13px] font-semibold whitespace-nowrap">{name}</b>
        <span className="truncate text-[11.5px] text-muted-foreground">
          {number} · from {parentName}
        </span>
        <BranchMenu branch={variant.branch} />
      </div>
      <p className="flex items-center gap-1 truncate text-[11px] text-muted-foreground">
        {receipt !== null && (
          <>
            <Check aria-hidden className="size-3 shrink-0 text-variance-success" strokeWidth={2.6} />
            {receipt}
          </>
        )}
        {state.state === "rendering" && ` · ${PLATFORM_LABELS[state.platform]} preview on the way`}
      </p>
      <div className="col-span-2 mt-0.5 flex items-center gap-[3px]">
        <Button variant="primary" className="h-7 px-1.5 text-[11.5px]" onClick={onUse}>
          Use this one
        </Button>
        <Button className="h-7 px-1.5 text-[11.5px] shadow-none" disabled={isCurrent} onClick={onPick}>
          Pick this one
        </Button>
        <Button
          variant="chip"
          className="ml-auto h-6 px-[5px] text-[10.5px]"
          onClick={() => onRefine("new-looks")}
        >
          New looks
        </Button>
        <Button
          variant="chip"
          className="h-6 px-[5px] text-[10.5px]"
          onClick={() => onRefine(mode === "flow" ? "new-journeys" : "new-layouts")}
        >
          {mode === "flow" ? "New journeys" : "New layouts"}
        </Button>
      </div>
    </section>
  );
}

const COPY_LABELS = { idle: "Copy", copied: "Copied", failed: "Can’t copy" } as const;
const COPIED_MS = 1500;

/** The variant's branch, copied to the clipboard from the menu, with a moment of "Copied". */
function BranchMenu({ branch }: { readonly branch: string }) {
  const [copy, setCopy] = useState<keyof typeof COPY_LABELS>("idle");
  useEffect(() => {
    if (copy === "idle") return;
    const timer = setTimeout(() => setCopy("idle"), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copy]);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Branch and more" className="ml-auto size-[22px]">
          <Ellipsis aria-hidden className="size-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-64">
        <DropdownMenuLabel>Branch</DropdownMenuLabel>
        <DropdownMenuItem
          onSelect={(event) => {
            // Stay open so the result shows.
            event.preventDefault();
            // Promise.resolve keeps a missing clipboard (an insecure page) on the failure path.
            Promise.resolve()
              .then(() => navigator.clipboard.writeText(branch))
              .then(
                () => setCopy("copied"),
                () => setCopy("failed"),
              );
          }}
        >
          <span className="truncate font-mono text-xs">{branch}</span>
          <span aria-live="polite" className="ml-auto text-[11px] text-muted-foreground">
            {COPY_LABELS[copy]}
          </span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Takes the selected row's place once the agent has applied the variant to the project. */
export function UsedVariant({ name, diffUrl }: { readonly name: string; readonly diffUrl: string }) {
  return (
    <div
      role="status"
      className="flex items-center gap-[9px] border-b border-border bg-variance-success/8 p-3"
    >
      <CircleCheck aria-hidden className="size-4 text-variance-success" />
      <b className="text-[13px] font-medium">{name} is now in your code</b>
      <a
        href={diffUrl}
        className="ml-auto text-[12.5px] font-medium whitespace-nowrap underline decoration-input underline-offset-[3px]"
      >
        View diff
      </a>
    </div>
  );
}
