import { Mark } from "../ui/mark.js";

/** Below 1024px the workspace doesn't fit; this shows instead of a broken layout. */
export function NarrowNotice() {
  return (
    <div className="hidden h-full flex-col items-center justify-center gap-3 p-6 text-center @max-[1023px]/workspace:flex">
      <span className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground">
        <Mark size={20} />
      </span>
      <p className="text-sm font-medium">Variance needs a wider window (at least 1024px)</p>
    </div>
  );
}
