import { type ReactNode, useEffect, useRef, useState } from "react";
import { InspirationGallery } from "../finds/inspiration-gallery.js";
import type { Theme } from "../top-bar/top-bar.js";
import { TreeDrawer, TreeDrawerClose } from "../tree/tree-drawer.js";
import { VariantsPanel } from "../tree/variants-panel.js";
import type { VariantsSource } from "../types.js";
import { cn } from "../ui/cn.js";
import { Announcer } from "./announcer.js";
import { Canvas } from "./canvas.js";
import { LeftColumn } from "./left-column.js";
import { NarrowNotice } from "./narrow-notice.js";
import { useIsWide } from "./use-is-wide.js";
import { useWorkspaceModel } from "./use-workspace-model.js";
import { useWorkspaceShortcuts } from "./use-workspace-shortcuts.js";
import { WorkspaceTopBar } from "./workspace-top-bar.js";

/** From this width the tree has its own column; narrower, it opens as a drawer. */
const WIDE_WORKSPACE = 1280;
/** The Details column's width is set once, as a variable both layouts read. */
const DETAILS_COLUMN = "[--details-column:clamp(340px,28vw,440px)]";
const COLUMNS = {
  wide: "grid-cols-[var(--details-column)_minmax(0,1fr)_clamp(400px,33vw,480px)]",
  narrow: "grid-cols-[var(--details-column)_minmax(0,1fr)]",
} as const;

export interface VariantsWorkspaceProps {
  readonly source: VariantsSource;
  readonly theme: Theme;
  readonly onThemeChange: (theme: Theme) => void;
  readonly className?: string;
}

/** The whole Codual Variants window: Details and the ask box on the left, the phone in the middle, the tree right. */
export function VariantsWorkspace({ source, theme, onThemeChange, className }: VariantsWorkspaceProps) {
  const model = useWorkspaceModel(source);
  const { snapshot, asks, view, askBox, finds } = model;
  const [isFixedOpen, setFixedOpen] = useState(false);
  const [isPickerOpen, setPickerOpen] = useState(false);
  const [isTreeOpen, setTreeOpen] = useState(false);
  const [treeShare, setTreeShare] = useState<number | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const isWide = useIsWide(root, WIDE_WORKSPACE);
  // The drawer is for narrow widths only: once wide, it counts as closed, so narrowing again doesn't reopen it.
  if (isWide && isTreeOpen) setTreeOpen(false);
  useWorkspaceShortcuts(model, root, () => setPickerOpen((on) => !on));
  // The chat hears which variant the page shows, to talk about it; its asks grow from the base, as the page's do.
  const shownId = view?.shown.id;
  useEffect(() => {
    if (shownId !== undefined) source.view(snapshot.screen, shownId);
  }, [source, snapshot.screen, shownId]);
  const [visited, setVisited] = useState<readonly string[]>([]);
  if (shownId !== undefined && visited.at(-1) !== shownId)
    setVisited([...visited.filter((id) => id !== shownId), shownId]);
  if (view === null) return null;
  const variantsPanel = (headerEnd?: ReactNode) => (
    // A screen's own: its selected round, Path only and open rounds start afresh on another screen.
    <VariantsPanel
      key={snapshot.screen}
      tree={snapshot.tree}
      details={snapshot.details}
      asks={asks}
      platform={view.platform}
      previewing={view.shown.id}
      base={view.base.id}
      visited={visited}
      onPreview={model.preview}
      onRetryPreview={source.retryPreview?.bind(source)}
      count={askBox.count}
      treeShare={treeShare}
      onTreeShareChange={setTreeShare}
      headerEnd={headerEnd}
    />
  );
  const openFixed = () => {
    model.selector.setSelecting(false);
    setFixedOpen(true);
  };

  return (
    <div
      ref={root}
      className={cn("@container/workspace h-full min-w-0 bg-background text-foreground", className)}
    >
      <NarrowNotice />
      <Announcer snapshot={snapshot} asks={asks} />
      <div className="grid h-full min-h-0 grid-rows-[52px_minmax(0,1fr)] @max-[1023px]/workspace:hidden">
        <WorkspaceTopBar
          model={model}
          view={view}
          theme={theme}
          onThemeChange={onThemeChange}
          treeToggle={
            isWide ? null : (
              <TreeDrawer isOpen={isTreeOpen} onOpenChange={setTreeOpen}>
                {variantsPanel(<TreeDrawerClose />)}
              </TreeDrawer>
            )
          }
          picker={{ isOpen: isPickerOpen, onOpenChange: setPickerOpen }}
          fixed={{ isOpen: isFixedOpen, onOpenChange: setFixedOpen }}
        />
        <div className={cn("grid min-h-0", DETAILS_COLUMN, isWide ? COLUMNS.wide : COLUMNS.narrow)}>
          <LeftColumn model={model} view={view} onOpenFixed={openFixed} />
          {model.isFinding && (
            <InspirationGallery
              finds={finds}
              askReferences={askBox.references}
              onClose={() => {
                finds.close();
                model.setFinding(false);
                model.findButton.current?.focus();
              }}
              className="col-[2/-1]"
            />
          )}
          {/* Hidden, not unmounted, while Find inspiration covers them, so they keep their place. */}
          <div hidden={model.isFinding} className="contents">
            <Canvas model={model} view={view} />
            {isWide && <div className="flex min-h-0 min-w-0">{variantsPanel()}</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
