import { Sparkles } from "lucide-react";
import { variantCount } from "../ask-summary.js";
import { Badge } from "../ui/badge.js";

const SLOT_WIDTH = 100;
const SLOT_GAP = 18;
const SLOT_STEP = SLOT_WIDTH + SLOT_GAP;
/** The dashed lines' height: down from the pill, across, then down into each slot. */
const LINES_HEIGHT = 32;
const SKELETON_BARS = [
  "mt-[22%] h-[5%] w-[38%]",
  "h-[2.4%] w-[62%]",
  "mt-[6%] h-[13%] w-full",
  "h-[13%] w-full",
  "mt-auto h-[7%] w-full",
];

/**
 * Before the first ask: "Your first ask", with dashed lines down to numbered slots where the variants will land. With
 * more slots than fit, they narrow and the lines stretch to match.
 */
export function EmptyTree({ count }: { readonly count: number }) {
  const slots = Array.from({ length: count }, (_, index) => index + 1);
  const width = count * SLOT_STEP - SLOT_GAP;
  const centers = slots.map((slot) => (slot - 1) * SLOT_STEP + SLOT_WIDTH / 2);
  const across = LINES_HEIGHT / 2;
  const drops = centers.map((center) => `M${center} ${across} V${LINES_HEIGHT}`).join(" ");
  return (
    <div className="flex min-h-0 flex-col items-center overflow-auto px-5 pt-6 pb-4 text-center">
      <Badge className="bg-background">
        <Sparkles aria-hidden />
        Your first ask
      </Badge>
      <svg
        aria-hidden
        viewBox={`0 0 ${width} ${LINES_HEIGHT}`}
        preserveAspectRatio="none"
        style={{ maxWidth: width, height: LINES_HEIGHT }}
        className="mt-1 w-full fill-none"
      >
        <path
          vectorEffect="non-scaling-stroke"
          className="stroke-variants-line stroke-[1.25] [stroke-dasharray:3_4]"
          d={`M${width / 2} 0 V${across} M${centers[0]} ${across} H${centers.at(-1)} ${drops}`}
        />
      </svg>
      <div aria-hidden className="flex w-full" style={{ gap: SLOT_GAP, maxWidth: width }}>
        {slots.map((slot) => (
          <div key={slot} className="min-w-0 flex-1 rounded-lg border border-dashed border-border px-1 pt-1">
            <div className="relative grid h-49.5 place-items-center overflow-hidden rounded-md border border-dashed border-input">
              <div className="pointer-events-none absolute inset-0 flex flex-col gap-[3.2%] px-[10%] pt-[12%] pb-[10%]">
                {SKELETON_BARS.map((size) => (
                  <i key={size} className={`block rounded-md bg-border opacity-70 ${size}`} />
                ))}
              </div>
              <span className="relative grid size-6 place-items-center rounded-full border border-input bg-background font-mono text-variants-caption">
                {slot}
              </span>
            </div>
            <div className="min-h-12 px-1 pt-1.5 text-left text-variants-caption font-medium text-muted-foreground">
              Variant {slot}
            </div>
          </div>
        ))}
      </div>
      <h3 className="mt-2 text-variants-strong">No variants yet</h3>
      <p className="mt-1 max-w-80 text-variants-meta text-muted-foreground">
        Ask on the left, and {variantCount(count)} appear here, each on its own branch. Click one to preview
        it.
      </p>
    </div>
  );
}
