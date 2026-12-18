import type { Selection } from "@codual/variants-core/browser";
import { type LucideIcon, MousePointer2, Route, Smartphone, X } from "lucide-react";
import { FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import type { SelectedArea } from "./area-ask.js";
import { AreaThumbnail } from "./area-thumbnail.js";
import { ASK_CHIP } from "./ask-chip-style.js";

const SELECTED = "border-variants-selection text-variants-selection";
const SELECT_A_SECTION = "Select a section";

const WHOLE_ICONS: Readonly<Record<Exclude<Selection["kind"], "part">, LucideIcon>> = {
  screen: Smartphone,
  flow: Route,
};

export interface ScopeChipProps {
  readonly selection: Selection;
  /** The selection in words, such as "Whole screen" or "Plans". */
  readonly name: string;
  /** What a whole ask covers here, such as "Whole screen", for going back from a section. */
  readonly wholeName: string;
  readonly isSelecting: boolean;
  /** The selected part, when it's placed on the preview, shown as a small picture of it. */
  readonly area: SelectedArea | undefined;
  readonly onClearPart: () => void;
}

/** What the ask changes: the whole screen, or the section selected with × to go back; a hint while selecting. */
export function ScopeChip(props: ScopeChipProps) {
  const { selection, name, isSelecting } = props;
  if (isSelecting) {
    return (
      <span className={cn(ASK_CHIP, SELECTED)}>
        <MousePointer2 aria-hidden className="size-3.5 shrink-0" />
        <ScopeName name={SELECT_A_SECTION} />
      </span>
    );
  }
  if (selection.kind === "part") return <PartChip {...props} />;
  return <WholeChip name={name} Icon={WHOLE_ICONS[selection.kind]} />;
}

/** The whole screen or flow. Pointing at it outlines the phone, which looks for `data-whole-scope`. */
function WholeChip({ name, Icon }: { readonly name: string; readonly Icon: LucideIcon }) {
  return (
    <span data-whole-scope="" className={ASK_CHIP}>
      <Icon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      <ScopeName name={name} />
    </span>
  );
}

function PartChip({ name, wholeName, area, onClearPart }: ScopeChipProps) {
  return (
    <span className={cn(ASK_CHIP, SELECTED, "pr-0.5 @max-[400px]/panel:pr-0.5")}>
      {area !== undefined && <AreaThumbnail src={area.src} rect={area.rect} />}
      <ScopeName name={name} />
      <button
        type="button"
        aria-label={`Back to the ${wholeName.toLowerCase()}`}
        onClick={onClearPart}
        className={cn(
          "grid size-6 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-variants-selection/10",
          FOCUS_RING,
        )}
      >
        <X aria-hidden className="size-3.5" />
      </button>
    </span>
  );
}

/** A scope's name, cut when it doesn't fit, whole on hover and to screen readers. */
function ScopeName({ name }: { readonly name: string }) {
  return (
    <>
      <span className="sr-only">Changes: </span>
      <span title={name} className="truncate">
        {name}
      </span>
    </>
  );
}
