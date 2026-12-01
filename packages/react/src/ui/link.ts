import { FOCUS_RING } from "./button.js";
import { cn } from "./cn.js";

/** A link, or a button that reads as one, inside a line of words. */
export const LINK = cn(
  "inline-flex min-h-6 shrink-0 cursor-pointer items-center rounded font-medium text-foreground underline decoration-input underline-offset-4 hover:decoration-foreground",
  FOCUS_RING,
);
