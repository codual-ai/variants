import type { Selection } from "@codual/variants-core/browser";
import { X } from "lucide-react";
import type { CSSProperties } from "react";
import type { PreviewScreen, Rect, Region } from "../types.js";
import { FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";

interface RegionsProps {
  readonly screen: PreviewScreen;
  readonly isSelecting: boolean;
  readonly selection: Selection | null;
  readonly onSelect: (selection: Selection | null) => void;
}

const SELECTED_OUTLINE = "bg-variants-selection/10 ring-2 ring-variants-selection";

const placed = ({ x, y, width, height }: Rect): CSSProperties => ({
  left: `${x * 100}%`,
  top: `${y * 100}%`,
  width: `${width * 100}%`,
  height: `${height * 100}%`,
});

/**
 * The Selector's parts on the screen: buttons while selecting, the selected part's label after. A part with a place
 * on the screen is drawn there; parts only the code locates are listed over the screen instead.
 */
export function Regions({ screen, isSelecting, selection, onSelect }: RegionsProps) {
  const selected = selection?.kind === "part" && selection.screen === screen.id ? selection.part : undefined;
  const choose = (region: Region) =>
    // Choosing the selected part again goes back to the whole screen.
    onSelect(region.id === selected ? null : { kind: "part", screen: screen.id, part: region.id });
  if (!isSelecting) {
    const region = screen.regions.find((each) => each.id === selected);
    return region === undefined ? null : (
      <span
        className={cn("absolute rounded-lg", region.rect === null ? "inset-x-0 top-3" : SELECTED_OUTLINE)}
        style={region.rect === null ? undefined : placed(region.rect)}
      >
        <button
          type="button"
          aria-label={`Deselect ${region.label}`}
          onClick={() => onSelect(null)}
          className={cn(
            "absolute -top-3 left-2 inline-flex h-6 cursor-pointer items-center gap-1 rounded-md bg-variants-selection px-2 text-xs font-medium text-variants-selection-foreground shadow-variants-sm",
            region.rect === null && "top-0",
            FOCUS_RING,
          )}
        >
          {region.label}
          <X aria-hidden className="size-3.5" />
        </button>
      </span>
    );
  }
  if (screen.regions.length === 0 && screen.layoutNote !== undefined) {
    return (
      <p
        role="status"
        className="absolute inset-x-3 top-10 rounded-lg bg-popover px-3 py-2 text-xs leading-normal text-popover-foreground shadow-variants-lg"
      >
        {screen.layoutNote}
      </p>
    );
  }
  const listed = screen.regions.filter((region) => region.rect === null);
  return (
    <>
      {screen.regions.map(
        (region) =>
          region.rect !== null && (
            <button
              key={region.id}
              type="button"
              aria-label={`Select ${region.label}`}
              aria-pressed={region.id === selected}
              onClick={() => choose(region)}
              className={cn(
                "absolute cursor-pointer rounded-lg outline-none ring-variants-selection hover:ring-2 focus-visible:ring-2",
                region.id === selected && SELECTED_OUTLINE,
              )}
              style={placed(region.rect)}
            />
          ),
      )}
      {listed.length > 0 && (
        <ul
          aria-label="Sections"
          className="absolute inset-x-3 top-10 flex flex-col gap-1 rounded-lg bg-popover p-1 text-popover-foreground shadow-variants-lg"
        >
          {listed.map((region) => (
            <li key={region.id}>
              <button
                type="button"
                aria-label={`Select ${region.label}`}
                aria-pressed={region.id === selected}
                onClick={() => choose(region)}
                className={cn(
                  "flex h-8 w-full cursor-pointer items-center rounded-md px-2 text-left text-xs font-medium hover:bg-accent aria-pressed:bg-variants-selection/10",
                  FOCUS_RING,
                )}
              >
                {region.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
