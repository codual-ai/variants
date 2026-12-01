import { Link } from "lucide-react";
import type { ShownReference } from "../types.js";
import { FOCUS_RING } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { hostOf } from "./references.js";

/** An ask's references: images as small pictures, links as chips with their site's name. */
export function SentReferences({ references }: { readonly references: readonly ShownReference[] }) {
  return (
    <ul aria-label="References sent" className="flex flex-wrap gap-1.5">
      {references.map((reference, index) => (
        // Two references can be the same picture, so their place is what tells them apart.
        // biome-ignore lint/suspicious/noArrayIndexKey: a sent ask's references never change.
        <li key={index} className="min-w-0">
          {reference.kind === "image" ? (
            <img
              src={reference.src}
              alt={`Reference ${index + 1}`}
              className="size-16 rounded border border-border object-cover"
            />
          ) : (
            <a
              href={reference.url}
              target="_blank"
              rel="noreferrer"
              className={cn(
                "inline-flex min-h-7 max-w-full items-center gap-1 rounded-md border border-border bg-muted px-2 text-variants-meta text-muted-foreground hover:text-foreground",
                FOCUS_RING,
              )}
            >
              <Link aria-hidden className="size-3.5 shrink-0" />
              <span className="truncate">{hostOf(reference.url)}</span>
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}
