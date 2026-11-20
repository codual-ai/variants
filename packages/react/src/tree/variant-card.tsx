import type { Platform, Variant } from "@variance/core/browser";
import { LoaderCircle } from "lucide-react";
import { Phone } from "../stage/phone.js";
import type { VariantDetails } from "../types.js";
import { FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { canPreview, variantState } from "../variant-state.js";
import { CARD_WIDTH, type Point, ROOT_HEIGHT, ROOT_WIDTH, THUMB_HEIGHT } from "./round-layout.js";

interface VariantCardProps {
  readonly variant: Variant;
  readonly details: VariantDetails | undefined;
  readonly platform: Platform;
  readonly at: Point;
  readonly isOnPath: boolean;
  readonly isPreviewing: boolean;
  readonly onPreview: (variantId: string) => void;
}

const CARD = `absolute cursor-pointer border border-border bg-background shadow-xs transition-[border-color,box-shadow,translate] hover:-translate-y-px hover:border-input hover:shadow-sm ${FOCUS_RING}`;

/** One variant in the tree: its first screen, name and summary, and a flag while it is still on the way. */
export function VariantCard({
  variant,
  details,
  platform,
  at,
  isOnPath,
  isPreviewing,
  onPreview,
}: VariantCardProps) {
  const state = variantState(variant, details);
  const screen = details?.screens[platform]?.[0];
  return (
    <button
      type="button"
      aria-pressed={isPreviewing}
      aria-disabled={!canPreview(variant) || undefined}
      tabIndex={isPreviewing ? 0 : -1}
      data-variant={variant.id}
      onClick={() => canPreview(variant) && onPreview(variant.id)}
      style={{ left: at.x, top: at.y, width: CARD_WIDTH }}
      className={cn(
        CARD,
        "rounded-[10px] px-[5px] pt-[5px] text-left",
        isOnPath && "border-foreground hover:border-foreground",
        isPreviewing && "ring-1 ring-foreground",
      )}
    >
      <span className="grid place-items-center rounded-md bg-variance-canvas py-1.5">
        <Phone platform={platform} image={screen?.image ?? null} height={`${THUMB_HEIGHT}px`} alt="" />
      </span>
      <span className="block px-[3px] pt-1.5 pb-[7px]">
        <b className="block truncate text-[11.5px] font-medium">{details?.name ?? variant.id}</b>
        <span className="block truncate text-[10.5px] text-muted-foreground">{details?.summary}</span>
      </span>
      {state.state === "rendering" && <Flag label="On the way…" />}
      {state.state === "drafting" && <Flag label="Drafting" />}
    </button>
  );
}

function Flag({ label }: { readonly label: string }) {
  return (
    <span className="absolute top-2.5 left-1/2 z-10 inline-flex h-[18px] -translate-x-1/2 items-center gap-1 rounded-full border border-border bg-background px-1.5 text-[10px] font-medium whitespace-nowrap text-muted-foreground shadow-xs">
      <LoaderCircle aria-hidden className="size-2.5 animate-spin" />
      {label}
    </span>
  );
}

interface RootCardProps {
  readonly variant: Variant;
  readonly details: VariantDetails | undefined;
  readonly platform: Platform;
  readonly left: number;
  readonly isPreviewing: boolean;
  readonly onPreview: (variantId: string) => void;
}

/** The app as it is in the code, at the top of the tree. */
export function RootCard({ variant, details, platform, left, isPreviewing, onPreview }: RootCardProps) {
  return (
    <button
      type="button"
      aria-pressed={isPreviewing}
      tabIndex={isPreviewing ? 0 : -1}
      data-variant={variant.id}
      onClick={() => onPreview(variant.id)}
      style={{ left, top: 0, width: ROOT_WIDTH, height: ROOT_HEIGHT }}
      className={cn(
        CARD,
        "flex items-center gap-2.5 rounded-[10px] border-foreground py-1.5 pr-3 pl-1.5 text-left hover:translate-y-0 hover:border-foreground",
        isPreviewing && "ring-1 ring-foreground",
      )}
    >
      <Phone
        platform={platform}
        image={details?.screens[platform]?.[0]?.image ?? null}
        height="40px"
        alt=""
      />
      <span>
        <b className="block text-xs font-medium">{details?.name ?? variant.id}</b>
        <span className="block font-mono text-[11px] text-muted-foreground">{variant.branch}</span>
      </span>
    </button>
  );
}
