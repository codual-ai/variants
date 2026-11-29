import { cn } from "./cn.js";

/**
 * A keyboard hint, such as S or ⌘ K: each key a glyph of its own with a little room between, in one small rounded
 * key. Hidden from screen readers; the control says its shortcut with `aria-keyshortcuts`.
 */
export function Kbd({
  keys,
  className,
}: {
  readonly keys: string | readonly string[];
  readonly className?: string;
}) {
  const glyphs = typeof keys === "string" ? [keys] : keys;
  return (
    <kbd
      aria-hidden
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center gap-0.5 rounded border border-border bg-background px-1 font-sans text-variants-caption font-normal text-muted-foreground",
        className,
      )}
    >
      {glyphs.map((glyph) => (
        <span key={glyph}>{glyph}</span>
      ))}
    </kbd>
  );
}
