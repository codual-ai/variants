import type { Platform, Selection, Variant } from "@codual/variants-core/browser";
import { LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";
import type { PreviewScreen, ScreenImage, VariantDetails } from "../types.js";
import { RENDERERS } from "../variant-state.js";
import { Phone } from "./phone.js";
import { PlatformMenu } from "./platform-menu.js";
import { Regions } from "./regions.js";

export interface StageProps {
  readonly variant: Variant;
  readonly details: VariantDetails | undefined;
  readonly platform: Platform;
  readonly onPlatformChange: (platform: Platform) => void;
  readonly isSelecting: boolean;
  readonly selection: Selection | null;
  readonly onSelect: (selection: Selection | null) => void;
}

/** The previewed variant on a big phone, the platform it shows, and whether the picture is real yet. */
export function Stage({ variant, details, platform, onPlatformChange, ...selector }: StageProps) {
  const screen = details?.screens[platform]?.[0];
  return (
    <section
      aria-label="Preview"
      className="variants-dots relative flex min-h-0 min-w-0 flex-col items-center justify-center bg-variants-canvas px-6 pt-14 pb-4 [container-type:size]"
    >
      <div className="absolute top-3 right-3 z-20">
        <PlatformMenu
          variant={variant}
          details={details}
          platform={platform}
          onPlatformChange={onPlatformChange}
        />
      </div>
      <div className="flex flex-col items-center gap-3">
        <Phone
          platform={platform}
          image={screen?.image ?? null}
          height="min(760px, calc(100cqh - 66px), calc((100cqw - 48px) * 844 / 390))"
          alt={shownName(variant, details)}
          className="shadow-variants-phone"
        >
          {screen !== undefined && <Regions screen={screen} {...selector} />}
        </Phone>
        <RenderPill screen={screen} platform={platform} isDrafting={variant.status.state === "drafting"} />
      </div>
    </section>
  );
}

/** What the phone shows, in words: "Your current screen", or the variant's name. */
function shownName(variant: Variant, details: VariantDetails | undefined): string {
  if (variant.parent === null) return "Your current screen";
  return details?.name ?? variant.id;
}

/** What the pill says while the real preview isn't ready. */
function waitingLabel(image: ScreenImage | null, isDrafting: boolean): ReactNode {
  if (image !== null) {
    return (
      <>
        Sketch
        <span className="font-normal text-muted-foreground">· real preview on the way</span>
      </>
    );
  }
  return isDrafting ? "Drafting…" : "Preview on the way…";
}

interface RenderPillProps {
  readonly screen: PreviewScreen | undefined;
  readonly platform: Platform;
  readonly isDrafting: boolean;
}

function RenderPill({ screen, platform, isDrafting }: RenderPillProps) {
  const image = screen?.image ?? null;
  return (
    <span className="inline-flex h-7 items-center gap-2 rounded-md border border-border bg-background px-2.5 text-xs font-medium whitespace-nowrap">
      {image?.kind === "real" ? (
        <>
          <span aria-hidden className="size-2 rounded-full bg-variants-success" />
          Real preview
          <span className="font-normal text-muted-foreground">
            · {RENDERERS[platform]}
            {image.seconds > 0 && ` · ${image.seconds}s`}
          </span>
        </>
      ) : (
        <>
          <LoaderCircle aria-hidden className="size-3.5 animate-spin" />
          {waitingLabel(image, isDrafting)}
        </>
      )}
    </span>
  );
}
