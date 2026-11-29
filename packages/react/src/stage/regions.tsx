import type { Selection } from "@codual/variants-core/browser";
import { X } from "lucide-react";
import { type CSSProperties, type ReactNode, useEffect, useState } from "react";
import { DRAWN_AREA } from "../asks/area-ask.js";
import type { PreviewScreen, Rect, Region } from "../types.js";
import { FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { AreaDrawer } from "./area-drawer.js";
import { PictureFrame } from "./picture-frame.js";
import { stackOrder } from "./stack-order.js";

interface RegionsProps {
  readonly screen: PreviewScreen;
  readonly isSelecting: boolean;
  readonly selection: Selection | null;
  readonly onSelect: (selection: Selection | null) => void;
  /** Selects an area dragged out on the screen. */
  readonly onDraw: (frame: Rect) => void;
}

export interface ChoiceProps {
  readonly regions: readonly Region[];
  readonly selectedId: string | undefined;
  readonly onChoose: (region: Region) => void;
}

type PlacedRegion = Region & { readonly rect: Rect };

const SELECTED_OUTLINE = "bg-variants-selection/10 ring-2 ring-variants-selection";
const OVERLAY_CARD =
  "absolute inset-x-3 top-10 rounded-lg bg-popover text-popover-foreground shadow-variants-lg";
const HINT = "Click a section, or drag to select an area.";
const MISSED = "No section there. Pick one from the list.";
const MISSED_MS = 2000;
const THIRDS = { vertical: ["top", "middle", "bottom"], horizontal: ["left", "center", "right"] } as const;

const rectStyle = ({ x, y, width, height }: Rect): CSSProperties => ({
  left: `${x * 100}%`,
  top: `${y * 100}%`,
  width: `${width * 100}%`,
  height: `${height * 100}%`,
});

const isPlaced = (region: Region): region is PlacedRegion => region.rect !== null;

const thirdOf = (start: number, size: number) => Math.min(2, Math.floor((start + size / 2) * 3));

/** Where a box sits on the screen, in words: "bottom left". */
function placeOf({ x, y, width, height }: Rect): string {
  return `${THIRDS.vertical[thirdOf(y, height)]} ${THIRDS.horizontal[thirdOf(x, width)]}`;
}

/** A region's name: its own, or where it is on the screen ("Bottom left area"), or its number. */
export function nameOf(region: Region, regions: readonly Region[]): string {
  if (region.label !== null) return region.label;
  if (region.rect === null) return `Area ${regions.indexOf(region) + 1}`;
  const place = placeOf(region.rect);
  return `${place.charAt(0).toUpperCase()}${place.slice(1)} area`;
}

/**
 * The Selector on the screen. While selecting, hovering outlines the smallest part under the pointer and clicking
 * selects it, and dragging selects the area drawn; parts only the code locates are listed beside the Selector button
 * instead. After, the selected part or area stays outlined.
 */
export function Regions({ screen, isSelecting, selection, onSelect, onDraw }: RegionsProps) {
  const selectedId =
    selection?.kind === "part" && selection.screen === screen.id ? selection.part : undefined;
  // Placed parts are fractions of the screenshot, so they sit on it as it shows, cropped to cover the screen.
  const onPicture = (placed: ReactNode) =>
    screen.image === null ? placed : <PictureFrame src={screen.image.src}>{placed}</PictureFrame>;
  if (!isSelecting) {
    const selected = screen.regions.find((each) => each.id === selectedId);
    if (selected === undefined) return null;
    const outline = <SelectedRegion region={selected} onClear={() => onSelect(null)} />;
    return selected.rect === null ? outline : onPicture(outline);
  }
  const choice: ChoiceProps = {
    regions: screen.regions,
    selectedId,
    onChoose: (region) =>
      onSelect(region.id === selectedId ? null : { kind: "part", screen: screen.id, part: region.id }),
  };
  const parts =
    screen.regions.length === 0 && screen.layoutNote !== undefined ? (
      <p role="status" className={cn(OVERLAY_CARD, "px-3 py-2 text-variants-meta")}>
        {screen.layoutNote}
      </p>
    ) : (
      <PlacedRegions
        {...choice}
        hasList={screen.regions.some((region) => !isPlaced(region))}
        onPicture={onPicture}
      />
    );
  return screen.image === null ? parts : <AreaDrawer onDraw={onDraw}>{parts}</AreaDrawer>;
}

/**
 * The parts placed on the screen, the smallest on top, with a hint on how to pick one; a click that hits none says
 * so for a moment.
 */
function PlacedRegions({
  regions,
  selectedId,
  onChoose,
  hasList,
  onPicture,
}: ChoiceProps & { readonly hasList: boolean; readonly onPicture: (placed: ReactNode) => ReactNode }) {
  const [hasMissed, setMissed] = useState(false);
  useEffect(() => {
    if (!hasMissed) return;
    const timer = setTimeout(() => setMissed(false), MISSED_MS);
    return () => clearTimeout(timer);
  }, [hasMissed]);
  const placed = regions.filter(isPlaced);
  if (placed.length === 0) return null;
  return (
    <>
      <div aria-hidden onClick={() => setMissed(true)} className="absolute inset-0 cursor-crosshair" />
      {onPicture(
        stackOrder(placed).map((region) => (
          <button
            key={region.id}
            type="button"
            aria-label={`Select ${nameOf(region, regions)}`}
            aria-pressed={region.id === selectedId}
            onClick={() => onChoose(region)}
            className={cn(
              "absolute cursor-pointer rounded-md outline-none ring-variants-selection hover:ring-2 focus-visible:ring-2",
              region.id === selectedId && SELECTED_OUTLINE,
            )}
            style={rectStyle(region.rect)}
          />
        )),
      )}
      <p
        role="status"
        className="pointer-events-none absolute inset-x-3 top-10 rounded-md bg-popover/95 px-2.5 py-1.5 text-center text-variants-meta text-popover-foreground shadow-variants-sm"
      >
        {hasMissed && hasList ? MISSED : HINT}
      </p>
    </>
  );
}

/** The parts only the code locates, listed in the Selector's popover. */
export function ListedRegions({ regions, selectedId, onChoose }: ChoiceProps) {
  const listed = regions.filter((region) => !isPlaced(region));
  if (listed.length === 0) return null;
  return (
    <ul aria-label="Sections" className="flex max-h-80 flex-col gap-0.5 overflow-auto p-1">
      {listed.map((region) => (
        <li key={region.id}>
          <button
            type="button"
            aria-label={`Select ${nameOf(region, regions)}`}
            aria-pressed={region.id === selectedId}
            onClick={() => onChoose(region)}
            className={cn(
              "flex h-8 w-full cursor-pointer items-center rounded-md px-2 text-left text-variants-meta font-medium hover:bg-accent aria-pressed:bg-variants-selection/10",
              FOCUS_RING,
            )}
          >
            {nameOf(region, regions)}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The selected part, outlined where it is, with a way to clear it. */
function SelectedRegion({ region, onClear }: { readonly region: Region; readonly onClear: () => void }) {
  const clearName = region.label === null ? "Clear the selected area" : `Deselect ${region.label}`;
  return (
    <span
      className={cn("absolute rounded-md", region.rect === null ? "inset-x-0 top-3" : SELECTED_OUTLINE)}
      style={region.rect === null ? undefined : rectStyle(region.rect)}
    >
      <button
        type="button"
        aria-label={clearName}
        onClick={onClear}
        className={cn(
          "absolute -top-3 left-2 inline-flex h-6 cursor-pointer items-center gap-1 rounded-md bg-variants-selection px-2 text-variants-meta font-medium text-variants-selection-foreground shadow-variants-sm",
          region.rect === null && "top-0",
          FOCUS_RING,
        )}
      >
        {region.label}
        <X aria-hidden className="size-3.5" />
      </button>
      {region.id === DRAWN_AREA && (
        <span role="status" className="sr-only">
          Area selected
        </span>
      )}
    </span>
  );
}
