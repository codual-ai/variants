import { ScreenSkeleton } from "../stage/phone.js";
import { FirstAskLabel } from "./round-label.js";
import { CARD_WIDTH, COLUMN_STEP, FIRST_ROW, ROOT_HEIGHT, THUMB_HEIGHT } from "./round-layout.js";

const SLOTS = [1, 2, 3] as const;

/** Before the first ask: dashed lines down to three numbered slots where the variants will land. */
export function EmptyTree({ width }: { readonly width: number }) {
  const centers = SLOTS.map((slot) => (slot - 1) * COLUMN_STEP + CARD_WIDTH / 2);
  return (
    <>
      <svg aria-hidden width={width} height={FIRST_ROW} className="absolute inset-0 fill-none">
        <path
          className="stroke-variance-line stroke-[1.25] [stroke-dasharray:3_4]"
          d={`M${width / 2} ${ROOT_HEIGHT + 8} V${FIRST_ROW - 20} M${centers[0]} ${FIRST_ROW} V${FIRST_ROW - 20} H${centers[2]} V${FIRST_ROW}`}
        />
      </svg>
      <FirstAskLabel width={width} />
      {SLOTS.map((slot, index) => (
        <div
          key={slot}
          aria-hidden
          className="absolute rounded-[10px] border border-dashed border-border px-[5px] pt-[5px]"
          style={{ left: (centers[index] ?? 0) - CARD_WIDTH / 2, top: FIRST_ROW, width: CARD_WIDTH }}
        >
          <div
            className="relative grid place-items-center overflow-hidden rounded-md border border-dashed border-input"
            style={{ height: THUMB_HEIGHT + 12 }}
          >
            <ScreenSkeleton className="pointer-events-none absolute inset-0" />
            <span className="relative grid size-[22px] place-items-center rounded-full border border-input bg-background font-mono text-[11px]">
              {slot}
            </span>
          </div>
          <div className="px-[3px] pt-1.5 pb-[7px] text-[11.5px] font-medium text-muted-foreground">
            Variant {slot}
            <span className="block text-[10.5px]">&nbsp;</span>
          </div>
        </div>
      ))}
    </>
  );
}
