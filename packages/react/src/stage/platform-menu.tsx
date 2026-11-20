import type { Platform, Variant } from "@variance/core/browser";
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
          "inline-flex h-8 cursor-pointer items-center gap-[7px] rounded-[7px] border border-border bg-background pr-[9px] pl-2.5 text-[12.5px] font-medium shadow-xs hover:border-input hover:bg-accent",
          FOCUS_RING,
        )}
      >
        <Smartphone aria-hidden className="size-3.5 text-muted-foreground" />
        {PLATFORM_LABELS[platform]}
        <StateDot state={current} />
        <ChevronDown aria-hidden className="size-3.5 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-[280px]">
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
              <Smartphone aria-hidden className="size-3.5 text-muted-foreground" />
              <span className="flex flex-col leading-tight font-medium">
                {PLATFORM_LABELS[option]}
                <small className="text-[11px] font-normal text-muted-foreground">{RENDERERS[option]}</small>
              </span>
              <StateLabel state={platformState(details, option)} />
              <span className="flex w-3.5">
                <MenuPrimitive.ItemIndicator>
                  <Check aria-hidden className="size-3.5" strokeWidth={2.4} />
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
        "inline-block size-[7px] shrink-0 rounded-full",
        state === "ready" && "bg-variance-success",
        state === "rendering" && "border-[1.5px] border-variance-subtle",
      )}
    />
  );
}

function StateLabel({ state }: { readonly state: PlatformState }) {
  return (
    <span
      className={cn(
        "ml-auto inline-flex items-center gap-[5px] text-[11.5px] text-muted-foreground",
        state === "ready" && "text-variance-success",
      )}
    >
      {state === "rendering" && <LoaderCircle aria-hidden className="size-[11px] animate-spin" />}
      {state === "ready" && <StateDot state="ready" />}
      {STATE_LABELS[state]}
    </span>
  );
}
