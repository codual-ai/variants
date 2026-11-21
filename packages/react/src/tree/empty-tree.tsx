import { ScreenSkeleton } from "../stage/phone.js";
import { FirstAskLabel } from "./round-label.js";
import { CARD_WIDTH, COLUMN_STEP, FIRST_ROW, ROOT_HEIGHT, THUMB_HEIGHT } from "./round-layout.js";

interface EmptyTreeProps {
  readonly width: number;
  /** How many slots to draw: the number of variants the next Explore ask makes. */
  readonly count: number;
}

/** Before the first ask: dashed lines down to numbered slots where the variants will land. */
export function EmptyTree({ width, count }: EmptyTreeProps) {
  const slots = Array.from({ length: count }, (_, index) => index + 1);
  const offset = (width - (count * COLUMN_STEP - (COLUMN_STEP - CARD_WIDTH))) / 2;
  const centers = slots.map((slot) => offset + (slot - 1) * COLUMN_STEP + CARD_WIDTH / 2);
  return (
    <>
      <svg aria-hidden width={width} height={FIRST_ROW} className="absolute inset-0 fill-none">
        <path
          className="stroke-variance-line stroke-[1.25] [stroke-dasharray:3_4]"
          d={`M${width / 2} ${ROOT_HEIGHT + 8} V${FIRST_ROW - 20} M${centers[0]} ${FIRST_ROW} V${FIRST_ROW - 20} H${centers.at(-1)} V${FIRST_ROW}`}
        />
      </svg>
      <FirstAskLabel width={width} />
      {slots.map((slot, index) => (
        <div
          key={slot}
          aria-hidden
          className="absolute rounded-lg border border-dashed border-border px-1 pt-1"
          style={{ left: (centers[index] ?? 0) - CARD_WIDTH / 2, top: FIRST_ROW, width: CARD_WIDTH }}
        >
          <div
            className="relative grid place-items-center overflow-hidden rounded-md border border-dashed border-input"
            style={{ height: THUMB_HEIGHT + 12 }}
          >
            <ScreenSkeleton className="pointer-events-none absolute inset-0" />
            <span className="relative grid size-6 place-items-center rounded-full border border-input bg-background font-mono text-xs">
              {slot}
            </span>
          </div>
          <div className="px-1 pt-1.5 pb-2 text-xs font-medium text-muted-foreground">
            Variant {slot}
            <span className="block text-xs">&nbsp;</span>
          </div>
        </div>
      ))}
    </>
  );
}
