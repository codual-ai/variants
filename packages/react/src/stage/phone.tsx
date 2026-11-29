import type { Platform } from "@codual/variants-core/browser";
import type { CSSProperties, ReactNode } from "react";
import type { ScreenImage } from "../types.js";
import { cn } from "../ui/cn.js";

export interface PhoneProps {
  readonly platform: Platform;
  readonly image: ScreenImage | null;
  /** The phone's height as a CSS length; everything else scales from it. */
  readonly height: string;
  readonly alt: string;
  readonly className?: string;
  readonly children?: ReactNode;
}

/**
 * A screen in a phone: an Android frame for Android, an iOS frame otherwise. A sketch gets a dashed outline and muted
 * colors, and a screen with nothing rendered yet shimmers while it is drawn.
 */
export function Phone({ platform, image, height, alt, className, children }: PhoneProps) {
  const isAndroid = platform === "android";
  const isSketch = image?.kind === "sketch";
  return (
    <div
      style={{ "--phone-h": height } as CSSProperties}
      className={cn(
        "relative box-border aspect-[390/844] h-(--phone-h) shrink-0 bg-variants-device inset-ring inset-ring-variants-device-edge",
        isAndroid
          ? "rounded-[calc(var(--phone-h)*42/844)] p-[calc(var(--phone-h)*10/844)]"
          : "rounded-[calc(var(--phone-h)*60/844)] p-[calc(var(--phone-h)*11/844)]",
        isSketch &&
          "border-[max(1.5px,calc(var(--phone-h)*5/844))] border-dashed border-input bg-transparent p-[calc(var(--phone-h)*6/844)] shadow-none inset-ring-0",
        className,
      )}
    >
      <div
        className={cn(
          "relative size-full overflow-hidden bg-background",
          isAndroid ? "rounded-[calc(var(--phone-h)*33/844)]" : "rounded-[calc(var(--phone-h)*49/844)]",
        )}
      >
        {image === null ? (
          <ScreenSkeleton look="drawing" className="size-full" />
        ) : (
          <img
            src={image.src}
            alt={alt}
            className={cn(
              "block size-full object-cover",
              isSketch && "opacity-80 saturate-[.35] contrast-[.92]",
            )}
          />
        )}
        {children}
      </div>
    </div>
  );
}

/** How a skeleton's bars look: shimmering while the screen is drawn, or still where a screen will go. */
const BAR_LOOKS = { drawing: "variants-shimmer", slot: "bg-border opacity-70" } as const;

interface ScreenSkeletonProps {
  readonly look: keyof typeof BAR_LOOKS;
  readonly className: string;
}

/** Bars in the rough shape of a screen, for one that isn't drawn yet. */
export function ScreenSkeleton({ look, className }: ScreenSkeletonProps) {
  return (
    <div aria-hidden className={cn("flex flex-col gap-[3.2%] px-[10%] pt-[12%] pb-[10%]", className)}>
      {[
        "mt-[22%] h-[5%] w-[38%]",
        "h-[2.4%] w-[62%]",
        "mt-[6%] h-[13%] w-full",
        "h-[13%] w-full",
        "mt-auto h-[7%] w-full",
      ].map((size) => (
        <i key={size} className={cn("block rounded-md", BAR_LOOKS[look], size)} />
      ))}
    </div>
  );
}
