import type { Tree } from "@codual/variants-core/browser";
import { History } from "lucide-react";
import { Fragment, type ReactNode, useState } from "react";
import type { ShownAsk } from "../shown-asks.js";
import type { VariantDetails } from "../types.js";
import { Badge } from "../ui/badge.js";
import { AskEntry } from "./ask-entry.js";

interface AsksPanelProps {
  readonly tree: Tree;
  readonly details: Readonly<Record<string, VariantDetails>>;
  readonly asks: readonly ShownAsk[];
  readonly previewing: string;
  readonly onPreview: (variantId: string) => void;
  /** Shown instead of the list before the first ask. */
  readonly firstRun: ReactNode;
  /** The composer, docked at the bottom. */
  readonly children: ReactNode;
}

/** Every ask so far, newest open and older ones folded, with a divider where an ask started from another variant. */
export function AsksPanel(props: AsksPanelProps) {
  const { tree, details, asks, previewing, onPreview, firstRun, children } = props;
  // Asks the person opened or folded; the rest follow the default, where only the newest is open.
  const [chosen, setChosen] = useState<ReadonlyMap<string, boolean>>(new Map());
  const variants = new Map(tree.variants.map((variant) => [variant.id, variant]));
  const latest = asks.at(-1)?.id;
  const isOpen = (id: string) => chosen.get(id) ?? id === latest;
  const toggle = (id: string) => setChosen((current) => new Map(current).set(id, !isOpen(id)));
  return (
    <aside aria-label="Asks" className="flex min-h-0 min-w-0 flex-col border-r border-border bg-muted/40">
      {asks.length > 0 && (
        <h2 className="flex h-12 shrink-0 items-center gap-2 px-4 text-sm font-semibold">
          <History aria-hidden className="size-4 text-muted-foreground" />
          History
          <Badge>{asks.length}</Badge>
        </h2>
      )}
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto px-3 pb-3">
        {asks.length === 0
          ? firstRun
          : asks.map((ask, index) => {
              const previous = asks[index - 1];
              const isNewStart = previous !== undefined && previous.from !== ask.from;
              return (
                <Fragment key={ask.id}>
                  {isNewStart && (
                    <p className="flex items-center gap-2 text-xs text-muted-foreground before:flex-1 before:border-t before:border-border after:flex-1 after:border-t after:border-border">
                      Started from{" "}
                      <span className="font-medium text-foreground">
                        {details[ask.from]?.name ?? ask.from}
                      </span>
                    </p>
                  )}
                  <AskEntry
                    ask={ask}
                    previewing={previewing}
                    onPreview={onPreview}
                    variants={variants}
                    details={details}
                    isOpen={isOpen(ask.id)}
                    onToggle={() => toggle(ask.id)}
                  />
                </Fragment>
              );
            })}
      </div>
      <div className="shrink-0 px-3 pb-3">{children}</div>
    </aside>
  );
}
