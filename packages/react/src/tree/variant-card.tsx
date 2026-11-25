import type { Platform, Variant } from "@variance/core/browser";
import { LoaderCircle } from "lucide-react";
import { Phone } from "../stage/phone.js";
import type { VariantDetails } from "../types.js";
import { Badge } from "../ui/badge.js";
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

const CARD = `absolute cursor-pointer border border-border bg-card shadow-variance-sm transition-[border-color,box-shadow,translate] hover:-translate-y-px hover:border-input hover:shadow-variance-sm ${FOCUS_RING}`;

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
        "rounded-lg px-1 pt-1 text-left",
        isOnPath && "border-foreground hover:border-foreground",
        isPreviewing && "ring-1 ring-foreground",
      )}
    >
      <span className="grid place-items-center rounded-md bg-variance-canvas py-1.5">
        <Phone platform={platform} image={screen?.image ?? null} height={`${THUMB_HEIGHT}px`} alt="" />
      </span>
      <span className="block px-1 pt-1.5 pb-2">
        <span className="block truncate text-xs font-medium">{details?.name ?? variant.id}</span>
        <span className="block truncate text-xs text-muted-foreground">{details?.summary}</span>
      </span>
      {state.state === "rendering" && <Flag label="Preview on the way…" />}
      {state.state === "drafting" && <Flag label={details?.isFixing === true ? "Fixing…" : "Drafting…"} />}
    </button>
  );
}

function Flag({ label }: { readonly label: string }) {
  return (
    <Badge className="absolute top-2.5 left-1/2 z-10 -translate-x-1/2">
      <LoaderCircle aria-hidden className="animate-spin" />
      {label}
    </Badge>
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
        "flex items-center gap-2 rounded-lg border-foreground py-1.5 pr-3 pl-1.5 text-left hover:translate-y-0 hover:border-foreground",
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
        <span title={details?.name ?? variant.id} className="block truncate text-xs font-medium">
          {details?.name ?? variant.id}
        </span>
        <span title={variant.branch} className="block truncate font-mono text-xs text-muted-foreground">
          {variant.branch}
        </span>
      </span>
    </button>
  );
}
