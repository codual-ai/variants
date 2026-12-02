import type { Platform, Variant } from "@codual/variants-core/browser";
import { BAR_BUTTON } from "../asks/variant-actions.js";
import type { VariantDetails } from "../types.js";
import { Button } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { StarButton, type StarProps } from "../ui/star-button.js";
import { previewStatus } from "../variant-state.js";
import { Phone } from "./phone.js";
import { PreviewPlaceholder } from "./preview-placeholder.js";
import { PreviewFailure, PreviewProgress } from "./preview-status.js";
import { PHONE_ASPECT, WHOLE_SCOPE_OUTLINE } from "./stage.js";

/** Both phones' height: their row's, which the names, status lines and buttons leave, or what its width allows. */
const PHONE_HEIGHT = `min(100cqh, calc(100cqw * ${PHONE_ASPECT}))`;

/** One of the two designs compared. */
export interface ComparedDesign {
  readonly variant: Variant;
  /** "Your current screen", or its name. */
  readonly name: string;
  readonly details: VariantDetails | undefined;
  /** Its star; `null` when it can't be starred. */
  readonly star: StarProps | null;
  readonly onKeep: () => void;
}

interface CompareStageProps {
  /** The design on the phone, then the one beside it. */
  readonly designs: readonly [ComparedDesign, ComparedDesign];
  readonly platform: Platform;
  readonly onDone: () => void;
}

/** Two designs side by side, at one size, each with its name above and Keep this one below. */
export function CompareStage({ designs: [first, second], platform, onDone }: CompareStageProps) {
  return (
    <section aria-label="Compare" className="variants-dots flex min-h-0 min-w-0 flex-col bg-variants-canvas">
      <div className="flex shrink-0 items-center justify-between gap-4 px-6 py-3">
        <h2 className="text-variants-title">Compare</h2>
        <Button variant="outline" onClick={onDone} className={BAR_BUTTON}>
          Done
        </Button>
      </div>
      {/* One grid for both, so each row is as tall as the taller design's and the phones stay one size. */}
      <div className="grid min-h-0 flex-1 grid-cols-2 grid-rows-[auto_minmax(0,1fr)_auto_auto] gap-x-6 gap-y-3 px-6 pb-3">
        <Design design={first} platform={platform} phoneClass={WHOLE_SCOPE_OUTLINE} />
        <Design design={second} platform={platform} />
      </div>
    </section>
  );
}

interface DesignProps {
  readonly design: ComparedDesign;
  readonly platform: Platform;
  /** The phone's, whose outline shows what the ask box's whole-screen chip is about. */
  readonly phoneClass?: string;
}

function Design({ design, platform, phoneClass }: DesignProps) {
  const { variant, name, details, star, onKeep } = design;
  const status = previewStatus(variant, details, platform);
  return (
    // biome-ignore lint/a11y/useSemanticElements: a design is a group, not a form's fieldset
    <div
      role="group"
      aria-label={name}
      className="row-span-4 grid min-w-0 grid-rows-subgrid justify-items-center"
    >
      <div className="flex max-w-full min-w-0 items-center gap-1">
        <h3 title={name} className="min-w-0 truncate text-variants-meta font-medium">
          {name}
        </h3>
        {star !== null && <StarButton key={variant.id} {...star} />}
      </div>
      <div className="grid size-full min-h-0 place-items-center [container-type:size]">
        <Phone
          platform={platform}
          image={details?.screens[platform]?.[0]?.image ?? null}
          height={PHONE_HEIGHT}
          alt={name}
          placeholder={<PreviewPlaceholder status={status} size="phone" />}
          className={cn("shadow-variants-phone", phoneClass)}
        />
      </div>
      <div className="max-w-full">
        <PreviewFailure status={status} diffUrl={undefined} onLoadAgain={undefined} />
        <PreviewProgress status={status} />
      </div>
      <Button variant="outline" aria-label={`Keep this one: ${name}`} onClick={onKeep} className={BAR_BUTTON}>
        Keep this one
      </Button>
    </div>
  );
}
