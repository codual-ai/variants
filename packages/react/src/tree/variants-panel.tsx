import { ancestors, type Platform, type Tree } from "@variance/core/browser";
import { GitBranch } from "lucide-react";
import { type KeyboardEvent, useEffect, useRef } from "react";
import { roundLabel } from "../ask-rounds.js";
import type { Ask, VariantDetails } from "../types.js";
import { Badge } from "../ui/badge.js";
import { Kbd } from "../ui/button.js";
import { revealIn } from "../ui/reveal.js";
import { canPreview, isSkipped } from "../variant-state.js";
import { EmptyTree } from "./empty-tree.js";
import { RoundLabel } from "./round-label.js";
import { layoutRounds, ROOT_WIDTH } from "./round-layout.js";
import { TreeLines } from "./tree-lines.js";
import { RootCard, VariantCard } from "./variant-card.js";

interface VariantsPanelProps {
  readonly tree: Tree;
  readonly details: Readonly<Record<string, VariantDetails>>;
  readonly asks: readonly Ask[];
  readonly platform: Platform;
  readonly previewing: string;
  readonly onPreview: (variantId: string) => void;
  /** How many variants the next Explore ask makes, for the empty state. */
  readonly count: number;
}

/** Every variant as a tree of rounds; your path from the original to the previewed one is drawn bold. */
export function VariantsPanel({
  tree,
  details,
  asks: allAsks,
  platform,
  previewing,
  onPreview,
  count,
}: VariantsPanelProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const shownOnce = useRef(false);
  // Brings the previewed card into view when the preview changes, but not on the first render.
  useEffect(() => {
    const element = scroller.current;
    if (!shownOnce.current || element === null) {
      shownOnce.current = true;
      return;
    }
    const card = [...element.querySelectorAll<HTMLElement>("[data-variant]")].find(
      (each) => each.dataset.variant === previewing,
    );
    if (card !== undefined) revealIn(element, card);
  }, [previewing]);
  const [root] = tree.variants;
  if (root === undefined) return null;
  const byId = new Map(tree.variants.map((variant) => [variant.id, variant]));
  // Variants the agent couldn't get working are left out of the tree.
  const asks = allAsks.map((ask) => ({
    ...ask,
    variants: ask.variants.filter((id) => {
      const variant = byId.get(id);
      return variant !== undefined && !isSkipped(variant);
    }),
  }));
  const layout = layoutRounds(root.id, asks, asks.length === 0 ? count : undefined);
  const path = new Set(
    byId.has(previewing) ? [...ancestors(tree, previewing).map((variant) => variant.id), previewing] : [],
  );
  const order = [root.id, ...asks.flatMap((ask) => ask.variants)].filter((id) => {
    const variant = byId.get(id);
    return variant !== undefined && canPreview(variant);
  });
  // Only the previewed card is in the tab order; arrow keys move the preview and the focus together.
  const browse = (event: KeyboardEvent<HTMLElement>) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    const next = order[order.indexOf(previewing) + step];
    if (step === 0 || next === undefined) return;
    event.preventDefault();
    onPreview(next);
    const card = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-variant]")].find(
      (element) => element.dataset.variant === next,
    );
    card?.focus();
  };
  const made = asks.reduce((total, ask) => total + ask.variants.length, 0);

  return (
    <aside
      aria-label="Variants"
      className="flex min-h-0 min-w-0 flex-1 flex-col border-l border-border bg-background"
    >
      <h2 className="flex h-12 shrink-0 items-center gap-2 px-4 text-sm font-semibold">
        <GitBranch aria-hidden className="size-4 text-muted-foreground" />
        Variants
        <Badge>
          {made}
          {asks.length > 0 && ` · ${asks.length} ${asks.length === 1 ? "round" : "rounds"}`}
        </Badge>
      </h2>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: arrow keys browse the cards that have focus inside */}
      <div ref={scroller} className="min-h-0 flex-1 overflow-auto px-3 pt-4 pb-3" onKeyDown={browse}>
        <div className="relative mx-auto" style={{ width: layout.width, height: layout.height + 6 }}>
          {asks.length === 0 ? (
            <EmptyTree width={layout.width} count={count} />
          ) : (
            <TreeLines asks={asks} layout={layout} path={path} />
          )}
          <RootCard
            variant={root}
            details={details[root.id]}
            platform={platform}
            left={(layout.width - ROOT_WIDTH) / 2}
            isPreviewing={previewing === root.id}
            onPreview={onPreview}
          />
          {asks.map((ask, index) => (
            <RoundLabel
              key={ask.id}
              ask={ask}
              label={roundLabel(asks, index)}
              layout={layout}
              isFirst={index === 0}
            />
          ))}
          <ul aria-label="Variants tree">
            {asks.flatMap((ask) =>
              ask.variants.map((id) => {
                const variant = byId.get(id);
                const at = layout.cards.get(id);
                if (variant === undefined || at === undefined) return null;
                return (
                  <li key={id}>
                    <VariantCard
                      variant={variant}
                      details={details[id]}
                      platform={platform}
                      at={at}
                      isOnPath={path.has(id)}
                      isPreviewing={previewing === id}
                      onPreview={onPreview}
                    />
                  </li>
                );
              }),
            )}
          </ul>
        </div>
        {asks.length === 0 && (
          <div className="px-5 pt-1 text-center">
            <div className="text-sm font-medium">No variants yet</div>
            <div className="mt-1 text-xs text-muted-foreground">
              Ask on the left and {count} variants grow here, each real code on its own branch. Click one to
              preview it.
            </div>
          </div>
        )}
      </div>
      <footer className="flex items-center gap-4 border-t border-border px-4 py-3 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <i aria-hidden className="w-3.5 border-t-2 border-foreground" />
          Your path
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i aria-hidden className="w-3.5 border-t-2 border-variance-line" />
          Other variants
        </span>
        <span className="ml-auto inline-flex items-center gap-1">
          <Kbd>←</Kbd>
          <Kbd>→</Kbd>
          browse
        </span>
      </footer>
    </aside>
  );
}
