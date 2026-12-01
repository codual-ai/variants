import type { Platform, Tree, Variant } from "@codual/variants-core/browser";
import { LoaderCircle, RotateCw } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { variantCount } from "../ask-summary.js";
import type { ShownAsk } from "../shown-asks.js";
import type { VariantDetails } from "../types.js";
import { Button } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { previewStatus } from "../variant-state.js";
import { EmptyTree } from "./empty-tree.js";
import { buildOutline } from "./outline.js";
import { RoundSection } from "./round-section.js";
import { repeatedTitles, type TreeData, variantsOf } from "./tree-data.js";
import { PathOnlyChip, TreeOptions } from "./tree-options.js";
import { TreeOutline } from "./tree-outline.js";
import { TreeSplit } from "./tree-split.js";
import { CURRENT_ROW, type OutlineView, useOutlineView } from "./use-outline-view.js";
import { versionsOf } from "./versions.js";

interface VariantsPanelProps {
  readonly tree: Tree;
  readonly details: Readonly<Record<string, VariantDetails>>;
  /** The asks with failed variants already left out. */
  readonly asks: readonly ShownAsk[];
  readonly platform: Platform;
  readonly previewing: string;
  /** The variant asks grow from, named by the ask box. */
  readonly base: string;
  /** The variants shown on the phone in this visit, the latest last. */
  readonly visited: readonly string[];
  readonly onPreview: (variantId: string) => void;
  /** Draws a variant's preview again; without it, failed previews offer nothing to do. */
  readonly onRetryPreview: ((variantId: string) => void) | undefined;
  /** How many variants the next Explore ask makes, for the empty state. */
  readonly count: number;
  /** How much of the column the tree takes, kept across screens and while the drawer is closed. */
  readonly treeShare: number | null;
  readonly onTreeShareChange: (share: number) => void;
  /** Put at the end of the header, such as the drawer's close button. */
  readonly headerEnd?: ReactNode;
}

const roundCount = (count: number) => (count === 1 ? "1 round" : `${count} rounds`);

/**
 * The right column: the rounds as an outline on top, each nested under the round it grew from, and the selected
 * round's variants as cards below, with a bar between them to resize.
 */
export function VariantsPanel(props: VariantsPanelProps) {
  const { tree, details, asks, platform, previewing, onPreview, onRetryPreview } = props;
  const [root] = tree.variants;
  const versions = versionsOf(root?.id ?? "", asks);
  const outline = buildOutline(asks, versions);
  const shownDesign = versions.designOf.get(previewing) ?? previewing;
  const phoneRound = outline.roundOf.get(shownDesign) ?? null;
  const byId = new Map(tree.variants.map((variant) => [variant.id, variant]));
  const isDrawn = (id: string) => {
    const variant = byId.get(id);
    return variant !== undefined && previewStatus(variant, details[id], platform).kind === "ready";
  };
  // What a round puts on the phone: the variant last shown from it, or else its first with a picture.
  const variantFor = (round: string) =>
    round === CURRENT_ROW
      ? root?.id
      : (props.visited.findLast((id) => outline.roundOf.get(id) === round) ??
        outline.rounds.get(round)?.ask.variants.find(isDrawn));
  const view = useOutlineView({ outline, previewing, phoneRound, variantFor, onPreview });
  if (root === undefined) return null;
  const data: TreeData = {
    outline,
    details,
    platform,
    byId,
    repeatedTitles: repeatedTitles(asks),
    root,
    phoneRound,
    previewing,
    shownDesign,
    base: props.base,
    onPreview,
    onRetryPreview,
  };
  const failed = asks
    .flatMap((ask) => variantsOf(data, ask))
    .filter((variant) => previewStatus(variant, details[variant.id], platform).kind === "failed");

  return (
    <aside
      aria-label="Variants"
      className="flex min-h-0 min-w-0 flex-1 flex-col border-l border-border bg-background"
    >
      <PanelHeader asks={asks} rounds={outline.rounds.size} view={view} end={props.headerEnd} />
      {failed.length > 0 && onRetryPreview !== undefined && (
        <RetryAll failed={failed} onRetryPreview={onRetryPreview} />
      )}
      {asks.length === 0 ? (
        <EmptyTree count={props.count} />
      ) : (
        <TreeSplit
          tree={<TreeOutline data={data} view={view} />}
          section={<RoundSection key={view.selected} data={data} view={view} />}
          isExpanded={view.isExpanded}
          share={props.treeShare}
          onShareChange={props.onTreeShareChange}
        />
      )}
    </aside>
  );
}

interface PanelHeaderProps {
  readonly asks: readonly ShownAsk[];
  readonly rounds: number;
  readonly view: OutlineView;
  readonly end: ReactNode;
}

/** "Variants · 18 rounds · 38 variants · 1 running", the Path only chip while it is on, and the ⋯ menu. */
function PanelHeader({ asks, rounds, view, end }: PanelHeaderProps) {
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
        {end}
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
