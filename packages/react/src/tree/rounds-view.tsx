import type { Tree, Variant } from "@codual/variants-core/browser";
import { LoaderCircle, RotateCw } from "lucide-react";
import { useRef, useState } from "react";
import { variantCount } from "../ask-summary.js";
import { StarterAsks } from "../asks/starter-asks.js";
import type { ShownAsk } from "../shown-asks.js";
import { Button } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { previewStatus } from "../variant-state.js";
import { EmptyTree } from "./empty-tree.js";
import { buildOutline } from "./outline.js";
import { RoundSection } from "./round-section.js";
import { repeatedTitles, type TreeData, variantsIn } from "./tree-data.js";
import { PathOnlyChip, TreeOptions } from "./tree-options.js";
import { TreeOutline } from "./tree-outline.js";
import { TreeSplit } from "./tree-split.js";
import { CURRENT_ROW, type OutlineView, useOutlineView } from "./use-outline-view.js";
import { versionsOf } from "./versions.js";

interface RoundsViewProps
  extends Pick<
    TreeData,
    | "details"
    | "platform"
    | "previewing"
    | "base"
    | "roundActions"
    | "starters"
    | "onPreview"
    | "onRetryPreview"
  > {
  readonly tree: Tree;
  /** The asks with failed variants already left out. */
  readonly asks: readonly ShownAsk[];
  /** The variants shown on the phone in this visit, the latest last. */
  readonly visited: readonly string[];
}

const roundCount = (count: number) => (count === 1 ? "1 round" : `${count} rounds`);

/**
 * The rounds as an outline on top, each nested under the round it grew from, and the selected round's variants as cards
 * below.
 */
export function RoundsView({ tree, asks, visited, ...shared }: RoundsViewProps) {
  const { details, platform, previewing, onPreview, onRetryPreview } = shared;
  const [root] = tree.variants;
  const outline = buildOutline(asks);
  const phoneRound = outline.roundOf.get(previewing) ?? null;
  const byId = new Map(tree.variants.map((variant) => [variant.id, variant]));
  const isDrawn = (id: string) => {
    const variant = byId.get(id);
    return variant !== undefined && previewStatus(variant, details[id], platform).kind === "ready";
  };
  // What a round puts on the phone: the variant last shown from it, or else its first with a picture.
  const variantFor = (round: string) =>
    round === CURRENT_ROW
      ? root?.id
      : (visited.findLast((id) => outline.roundOf.get(id) === round) ??
        outline.rounds.get(round)?.variants.find(isDrawn));
  const view = useOutlineView({ outline, previewing, phoneRound, variantFor, onPreview });
  if (root === undefined) return null;
  const data: TreeData = {
    ...shared,
    outline,
    byId,
    repeatedTitles: repeatedTitles(asks),
    root,
    phoneRound,
    versions: versionsOf(previewing, root.id, asks),
  };
  const failed = asks
    .flatMap((ask) => variantsIn(data, ask.variants))
    .filter((variant) => previewStatus(variant, details[variant.id], platform).kind === "failed");

  return (
    <>
      <PanelHeader asks={asks} rounds={outline.rounds.size} view={view} />
      {failed.length > 0 && onRetryPreview !== undefined && (
        <RetryAll failed={failed} onRetryPreview={onRetryPreview} />
      )}
      {asks.length === 0 ? (
        <div className="variants-scroll flex min-h-0 flex-1 flex-col gap-2 border-b border-border">
          <div className="mx-auto w-full max-w-120 px-4 pt-4">
            <StarterAsks {...shared.starters} />
          </div>
          <EmptyTree count={shared.starters.count} />
        </div>
      ) : (
        <TreeSplit
          tree={<TreeOutline data={data} view={view} />}
          section={<RoundSection data={data} view={view} />}
          isExpanded={view.isExpanded}
        />
      )}
    </>
  );
}

interface PanelHeaderProps {
  readonly asks: readonly ShownAsk[];
  readonly rounds: number;
  readonly view: OutlineView;
}

/** "Variants · 18 rounds · 38 variants · 1 running", the Path only chip while it is on, and the ⋯ menu. */
function PanelHeader({ asks, rounds, view }: PanelHeaderProps) {
  const options = useRef<HTMLButtonElement>(null);
  const made = asks.reduce((total, ask) => total + ask.variants.length, 0);
  const running = asks.filter((ask) => ask.seconds === null).length;
  return (
    <div className="flex h-12 shrink-0 items-center gap-2 border-b border-border px-4">
      <h2 className="flex min-w-0 items-center gap-2 text-variants-title">
        Variants
        <span className="truncate text-variants-meta font-normal text-muted-foreground">
          {rounds > 0 && `${roundCount(rounds)} · `}
          {variantCount(made)}
        </span>
        {running > 0 && (
          <span className="inline-flex items-center gap-1 text-variants-meta font-normal whitespace-nowrap text-muted-foreground">
            <LoaderCircle aria-hidden className="size-3.5 animate-spin motion-reduce:hidden" />
            {running} running
          </span>
        )}
      </h2>
      {rounds > 0 && view.isPathOnly && (
        <PathOnlyChip
          onTurnOff={() => {
            view.setPathOnly(false);
            options.current?.focus();
          }}
        />
      )}
      <span className="ml-auto flex shrink-0 items-center">
        {rounds > 0 && <TreeOptions view={view} triggerRef={options} />}
      </span>
    </div>
  );
}

/**
 * "2 without a preview · Try again", which draws each again once: it stays off until the failed previews change, so
 * a second click sends nothing more.
 */
function RetryAll({
  failed,
  onRetryPreview,
}: {
  readonly failed: readonly Variant[];
  readonly onRetryPreview: (variantId: string) => void;
}) {
  const ids = failed.map((variant) => variant.id).join("\n");
  const [retried, setRetried] = useState<string | null>(null);
  const isRetrying = retried === ids;
  return (
    <div className="shrink-0 border-b border-border px-3 py-1">
      <Button
        variant="ghost"
        size="xs"
        className="font-normal"
        aria-disabled={isRetrying || undefined}
        onClick={() => {
          if (isRetrying) return;
          setRetried(ids);
          for (const variant of failed) onRetryPreview(variant.id);
        }}
      >
        <RotateCw aria-hidden className={cn(isRetrying && "animate-spin motion-reduce:animate-none")} />
        {failed.length} without a preview · Try again
      </Button>
    </div>
  );
}
