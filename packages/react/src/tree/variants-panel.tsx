import { ancestors, type Platform, type Tree, type Variant } from "@codual/variants-core/browser";
import { GitBranch, LoaderCircle, RotateCw } from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { askText, roundLabel, sourceName } from "../ask-rounds.js";
import { variantCount } from "../ask-summary.js";
import type { ShownAsk } from "../shown-asks.js";
import type { VariantDetails } from "../types.js";
import { Button } from "../ui/button.js";
import { cn } from "../ui/cn.js";
import { revealIn } from "../ui/reveal.js";
import { previewStatus } from "../variant-state.js";
import { EmptyTree } from "./empty-tree.js";
import { RoundRow, type RoundWords } from "./round-label.js";
import { CARD_WIDTH, layoutRounds, ROOT_WIDTH, type RoundsLayout } from "./round-layout.js";
import { treeKeyTarget } from "./tree-keys.js";
import { TreeLines } from "./tree-lines.js";
import { RootCard, VariantCard } from "./variant-card.js";
import { VersionList } from "./version-list.js";
import { hasRow, versionsOf } from "./versions.js";

interface VariantsPanelProps {
  readonly tree: Tree;
  readonly details: Readonly<Record<string, VariantDetails>>;
  /** The asks with failed variants already left out. */
  readonly asks: readonly ShownAsk[];
  readonly platform: Platform;
  readonly previewing: string;
  /** The variant asks grow from, marked in the tree. */
  readonly base: string;
  readonly onPreview: (variantId: string) => void;
  /** Draws a variant's preview again; without it, failed previews offer nothing to do. */
  readonly onRetryPreview: ((variantId: string) => void) | undefined;
  /** How many variants the next Explore ask makes, for the empty state. */
  readonly count: number;
}

/**
 * Every variant as a tree of rounds; your path from the original to the previewed one is drawn bold, and a design's
 * Refines are listed as versions under its card. Every round folds to one row and opens again; only the newest and
 * the one holding the previewed variant start open.
 */
export function VariantsPanel(props: VariantsPanelProps) {
  const { tree, details, asks, platform, previewing, base, onPreview, onRetryPreview, count } = props;
  const rootId = tree.variants[0]?.id ?? "";
  const versions = versionsOf(rootId, asks);
  const rows = asks.filter((ask) => hasRow(ask, rootId, versions));
  const shownDesign = versions.designOf.get(previewing) ?? previewing;
  const holdsPreview = (ask: ShownAsk) => ask.variants.includes(shownDesign);
  const scroller = useRef<HTMLDivElement>(null);
  // Rounds the person folded or unfolded; the rest follow the default.
  const [chosen, setChosen] = useState<ReadonlyMap<string, boolean>>(new Map());
  // Previewing a variant in a round the person folded opens that round again.
  const [seenPreview, setSeenPreview] = useState(previewing);
  if (seenPreview !== previewing) {
    setSeenPreview(previewing);
    const holder = rows.find(holdsPreview);
    if (holder !== undefined && chosen.get(holder.id) === false) {
      setChosen((current) => {
        const next = new Map(current);
        next.delete(holder.id);
        return next;
      });
    }
  }
  // Brings the previewed card into view, scrolling only the tree, whenever the preview changes or the tree shows.
  useEffect(() => {
    const element = scroller.current;
    const card = element?.querySelector<HTMLElement>(`[data-variant="${CSS.escape(previewing)}"]`);
    if (element !== null && element !== undefined && card !== null && card !== undefined)
      revealIn(element, card);
  }, [previewing]);
  const [root] = tree.variants;
  if (root === undefined) return null;
  const byId = new Map(tree.variants.map((variant) => [variant.id, variant]));
  const path = new Set(
    byId.has(previewing) ? [...ancestors(tree, previewing).map((variant) => variant.id), previewing] : [],
  );
  const newest = rows.at(-1)?.id;
  const isOpen = (ask: ShownAsk) => chosen.get(ask.id) ?? (ask.id === newest || holdsPreview(ask));
  const layout = layoutRounds(root.id, rows, isOpen, versions);
  // Tab reaches the tree on the card of the design on the phone, or on the root while that card isn't shown.
  const tabStop = layout.cards.has(shownDesign) ? shownDesign : root.id;
  const variantsOf = (ask: ShownAsk) =>
    ask.variants.flatMap((id) => {
      const variant = byId.get(id);
      return variant === undefined ? [] : [variant];
    });
  const wordsOf = (ask: ShownAsk): RoundWords => ({
    round: roundLabel(asks, asks.indexOf(ask)),
    text: askText(ask),
    isTyped: ask.quickAsk === null,
    from: sourceName(ask, details),
  });
  const focusCard = (container: HTMLElement, id: string): boolean => {
    const card = container.querySelector<HTMLElement>(`[data-variant="${CSS.escape(id)}"]`);
    card?.focus();
    return card !== null;
  };
  const browse = (event: KeyboardEvent<HTMLElement>) => {
    const focused = event.target instanceof HTMLElement ? event.target.dataset.variant : undefined;
    if (focused === undefined) return;
    const target = treeKeyTarget(event.key, focused, root.id, rows);
    if (target === undefined) return;
    event.preventDefault();
    const variant = byId.get(target);
    if (variant !== undefined && variant.status.state !== "drafting") onPreview(target);
    const container = event.currentTarget;
    // A card in a folded round shows once its preview opens the round, so it is focused on the next frame.
    if (!focusCard(container, target)) requestAnimationFrame(() => focusCard(container, target));
  };
  const made = asks.reduce((total, ask) => total + ask.variants.length, 0);
  const running = asks.filter((ask) => ask.seconds === null).length;
  const failed = asks
    .flatMap(variantsOf)
    .filter((variant) => previewStatus(variant, details[variant.id], platform).kind === "failed");

  return (
    <aside
      aria-label="Variants"
      className="flex min-h-0 min-w-0 flex-1 flex-col border-l border-border bg-background"
    >
      <h2 className="flex h-12 shrink-0 items-center gap-2 px-4 text-variants-title">
        <GitBranch aria-hidden className="size-4 text-muted-foreground" />
        Variants
        <span className="text-variants-meta font-normal text-muted-foreground">{variantCount(made)}</span>
        {running > 0 && (
          <span className="inline-flex items-center gap-1 text-variants-meta font-normal whitespace-nowrap text-muted-foreground">
            <LoaderCircle aria-hidden className="size-3.5 animate-spin motion-reduce:hidden" />
            {running} running
          </span>
        )}
      </h2>
      {failed.length > 0 && onRetryPreview !== undefined && (
        <RetryAll failed={failed} onRetryPreview={onRetryPreview} />
      )}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: arrow keys browse the cards that have focus inside */}
      <div ref={scroller} className="min-h-0 flex-1 overflow-auto px-3 pt-4 pb-3" onKeyDown={browse}>
        <div className="relative mx-auto" style={{ width: layout.width, height: layout.height + 6 }}>
          <TreeLines layout={layout} path={path} />
          <RootCard
            variant={root}
            details={details[root.id]}
            platform={platform}
            left={(layout.width - ROOT_WIDTH) / 2}
            isPreviewing={previewing === root.id}
            isTabStop={tabStop === root.id}
            onPreview={onPreview}
          />
          {layout.rows.map(({ ask, top, isOpen: open }) => (
            <RoundRow
              key={ask.id}
              ask={ask}
              words={wordsOf(ask)}
              top={top}
              width={layout.width}
              isOpen={open}
              hasLine={layout.trunks.has(ask.id)}
              onToggle={() => setChosen((current) => new Map(current).set(ask.id, !open))}
              variants={variantsOf(ask)}
              details={details}
            />
          ))}
          {[...layout.versionLists].map(([id, at]) => {
            const design = byId.get(id);
            return design === undefined ? null : (
              <VersionList
                key={id}
                design={design}
                versions={versions.of.get(id) ?? []}
                byId={byId}
                style={{ left: at.x, top: at.y, width: CARD_WIDTH }}
                className="absolute"
                previewing={previewing}
                base={base}
                onPreview={onPreview}
              />
            );
          })}
          <ul aria-label="Variants tree">
            {layout.rows.flatMap(({ ask }) => {
              const variants = variantsOf(ask);
              return variants.map((variant, index) => (
                <CardItem
                  key={variant.id}
                  variant={variant}
                  place={index + 1}
                  of={variants.length}
                  round={wordsOf(ask).round}
                  layout={layout}
                  path={path}
                  tabStop={tabStop}
                  {...props}
                />
              ));
            })}
          </ul>
        </div>
        {asks.length === 0 && <EmptyTree count={count} />}
      </div>
    </aside>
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
    <div className="-mt-2 shrink-0 px-3 pb-1">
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

type CardItemProps = VariantsPanelProps & {
  readonly variant: Variant;
  readonly place: number;
  readonly of: number;
  readonly round: string;
  readonly layout: RoundsLayout<ShownAsk>;
  readonly path: ReadonlySet<string>;
  readonly tabStop: string;
};

/** A card in an open round; a folded round's cards aren't shown. */
function CardItem({ variant, place, of, round, layout, path, tabStop, ...props }: CardItemProps) {
  const at = layout.cards.get(variant.id);
  if (at === undefined) return null;
  return (
    <li>
      <VariantCard
        variant={variant}
        details={props.details[variant.id]}
        platform={props.platform}
        at={at}
        round={round}
        place={place}
        of={of}
        isOnPath={path.has(variant.id)}
        isPreviewing={props.previewing === variant.id}
        isTabStop={tabStop === variant.id}
        isBase={props.base === variant.id}
        onPreview={props.onPreview}
        onRetry={props.onRetryPreview}
      />
    </li>
  );
}
