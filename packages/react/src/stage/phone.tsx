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
  /** What shows while there is no picture; a blank screen by default. */
  readonly placeholder?: ReactNode;
  readonly className?: string;
  readonly children?: ReactNode;
}

/**
 * A screen in a phone: an Android frame for Android, an iOS frame otherwise. A screen with nothing drawn yet shows its
 * placeholder.
 */
export function Phone({ platform, image, height, alt, placeholder, className, children }: PhoneProps) {
  const isAndroid = platform === "android";
  return (
    <div
      style={{ "--phone-h": height } as CSSProperties}
      className={cn(
        "relative box-border aspect-[390/844] h-(--phone-h) shrink-0 bg-variants-device inset-ring inset-ring-variants-device-edge",
        isAndroid
          ? "rounded-[calc(var(--phone-h)*42/844)] p-[calc(var(--phone-h)*10/844)]"
          : "rounded-[calc(var(--phone-h)*60/844)] p-[calc(var(--phone-h)*11/844)]",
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
          (placeholder ?? <div aria-hidden className="size-full bg-muted" />)
        ) : (
          <img src={image.src} alt={alt} className="block size-full object-cover" />
        )}
        {children}
      </div>
    </div>
  );
}
