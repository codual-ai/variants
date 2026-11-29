import { GitBranchPlus } from "lucide-react";
import { variantCount } from "../ask-summary.js";

/** Before the first ask: where the variants will appear. */
export function EmptyTree({ count }: { readonly count: number }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 pt-10 text-center">
      <span className="grid size-10 place-items-center rounded-full border border-border bg-muted text-muted-foreground">
        <GitBranchPlus aria-hidden className="size-5" />
      </span>
      <h3 className="text-variants-strong">Your variants appear here</h3>
      <p className="max-w-64 text-variants-meta text-muted-foreground">
        Ask on the left to get {variantCount(count)}, each on its own branch.
      </p>
    </div>
  );
}
