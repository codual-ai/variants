import type { Selection } from "@variance/core/browser";
import { X } from "lucide-react";
import type { PreviewScreen } from "../types.js";
import { FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";

interface RegionsProps {
  readonly screen: PreviewScreen;
  readonly isSelecting: boolean;
  readonly selection: Selection | null;
  readonly onSelect: (selection: Selection | null) => void;
}

/** The Selector's parts drawn over the screen: buttons while selecting, an outline on the selected part. */
export function Regions({ screen, isSelecting, selection, onSelect }: RegionsProps) {
  const selected = selection?.kind === "part" && selection.screen === screen.id ? selection.part : undefined;
  const shown = isSelecting ? screen.regions : screen.regions.filter((region) => region.id === selected);
  return shown.map((region) => {
    const { x, y, width, height } = region.rect;
    const style = {
      left: `${x * 100}%`,
      top: `${y * 100}%`,
      width: `${width * 100}%`,
      height: `${height * 100}%`,
    };
    const isSelected = region.id === selected;
    const outline = cn(
      "absolute rounded-lg",
      isSelected && "bg-variance-selection/10 ring-2 ring-variance-selection",
    );
    if (!isSelecting)
      return (
        <span key={region.id} className={outline} style={style}>
          <button
            type="button"
            aria-label={`Deselect ${region.label}`}
            onClick={() => onSelect(null)}
            className={cn(
              "absolute -top-3 left-2 inline-flex h-6 cursor-pointer items-center gap-1 rounded-full bg-variance-selection px-2.5 text-[11.5px] font-medium text-variance-selection-foreground shadow-sm",
              FOCUS_RING,
            )}
          >
            {region.label}
            <X aria-hidden className="size-3" />
          </button>
        </span>
      );
    return (
      <button
        key={region.id}
        type="button"
        aria-label={`Select ${region.label}`}
        aria-pressed={isSelected}
        // Clicking the selected part again goes back to the whole screen.
        onClick={() => onSelect(isSelected ? null : { kind: "part", screen: screen.id, part: region.id })}
        className={cn(
          outline,
          "cursor-pointer outline-none ring-variance-selection hover:ring-[1.5px] focus-visible:ring-2",
        )}
        style={style}
      />
    );
  });
}
