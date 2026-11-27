import type { Platform, Variant } from "@codual/variants-core/browser";
import { Check, ChevronDown, LoaderCircle, Smartphone } from "lucide-react";
import { DropdownMenu as MenuPrimitive } from "radix-ui";
import type { VariantDetails } from "../types.js";
import { FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu.js";
import { PLATFORM_LABELS, type PlatformState, platformState, RENDERERS } from "../variant-state.js";

export interface PlatformMenuProps {
  readonly variant: Variant;
  readonly details: VariantDetails | undefined;
  readonly platform: Platform;
  readonly onPlatformChange: (platform: Platform) => void;
}

const STATE_LABELS: Readonly<Record<PlatformState, string>> = {
  ready: "Ready",
  rendering: "On the way",
};

/** Which platform the phone shows, with each platform's render state for the previewed variant. */
export function PlatformMenu({ variant, details, platform, onPlatformChange }: PlatformMenuProps) {
  const current = platformState(details, platform);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Platform: ${PLATFORM_LABELS[platform]}, ${STATE_LABELS[current]}`}
        className={cn(
          "inline-flex h-8 cursor-pointer items-center gap-2 rounded-md border border-border bg-background px-3 text-sm font-medium shadow-variants-sm hover:bg-accent",
          FOCUS_RING,
        )}
      >
        <Smartphone aria-hidden className="size-4 text-muted-foreground" />
        {PLATFORM_LABELS[platform]}
        <StateDot state={current} />
        <ChevronDown aria-hidden className="size-4 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-72">
        <DropdownMenuLabel>Preview on</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={platform}
          onValueChange={(value) => {
            const next = variant.platforms.find((option) => option === value);
            if (next !== undefined) onPlatformChange(next);
          }}
        >
          {variant.platforms.map((option) => (
            <DropdownMenuRadioItem key={option} value={option}>
              <Smartphone aria-hidden className="size-4 text-muted-foreground" />
              <span className="flex flex-col">
                {PLATFORM_LABELS[option]}
                <small className="text-xs font-normal text-muted-foreground">{RENDERERS[option]}</small>
              </span>
              <StateLabel state={platformState(details, option)} />
              <span className="flex w-4">
                <MenuPrimitive.ItemIndicator>
                  <Check aria-hidden className="size-4" />
                </MenuPrimitive.ItemIndicator>
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function StateDot({ state }: { readonly state: PlatformState }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block size-2 shrink-0 rounded-full",
        state === "ready" && "bg-variants-success",
        state === "rendering" && "border-2 border-variants-subtle",
      )}
    />
  );
}

function StateLabel({ state }: { readonly state: PlatformState }) {
  return (
    <span
      className={cn(
        "ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground",
        state === "ready" && "text-variants-success",
      )}
    >
      {state === "rendering" && <LoaderCircle aria-hidden className="size-3.5 animate-spin" />}
      {state === "ready" && <StateDot state="ready" />}
      {STATE_LABELS[state]}
    </span>
  );
}
