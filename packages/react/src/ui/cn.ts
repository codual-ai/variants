import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/** The type scale's sizes, so a later size replaces an earlier one and never a text color. */
const TYPE_SCALE = ["caption", "meta", "body", "strong", "title", "heading"].map(
  (size) => `variants-${size}`,
);

const merge = extendTailwindMerge({ extend: { theme: { text: TYPE_SCALE } } });

/** Joins class names, letting later Tailwind classes override earlier ones. */
export function cn(...inputs: readonly ClassValue[]): string {
  return merge(clsx(inputs));
}
