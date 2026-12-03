import { useRef, useState } from "react";
import { InspirationGallery } from "../finds/inspiration-gallery.js";
import { LeftPanel } from "../panel/left-panel.js";
import type { Theme } from "../top-bar/top-bar.js";
import type { PanelView } from "../tree/rounds-view.js";
import type { VariantsSource } from "../types.js";
import { cn } from "../ui/cn.js";
import { Toast } from "../ui/toast.js";
import { Announcer } from "./announcer.js";
import { Canvas } from "./canvas.js";
import { NarrowNotice } from "./narrow-notice.js";
import { useDesignToast } from "./use-design-toast.js";
import { useWorkspaceModel } from "./use-workspace-model.js";
import { useWorkspaceShortcuts } from "./use-workspace-shortcuts.js";
import { WorkspaceTopBar } from "./workspace-top-bar.js";

/** The panel is wide enough to compare pictures in, and always leaves the phone room at its whole height. */
const COLUMNS = "grid-cols-[clamp(480px,44cqw,760px)_minmax(0,1fr)]";

export interface VariantsWorkspaceProps {
  readonly source: VariantsSource;
  readonly theme: Theme;
  readonly onThemeChange: (theme: Theme) => void;
  readonly className?: string;
}

/** The whole Codual Variants window: the rounds, their variants and the ask box on the left, the phone on the right. */
export function VariantsWorkspace({ source, theme, onThemeChange, className }: VariantsWorkspaceProps) {
  const model = useWorkspaceModel(source);
  const { snapshot, asks, view, askBox, finds } = model;
  const [isPickerOpen, setPickerOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const toast = useDesignToast(snapshot, source.undoUse?.bind(source), root);
  useWorkspaceShortcuts(model, root, {
    onPicker: () => setPickerOpen((on) => !on),
    onDismissToast: toast.dismiss,
  });
  const shownId = view?.shown.id;
  const [visited, setVisited] = useState<readonly string[]>([]);
  const [panelView, setPanelView] = useState<PanelView>("variants");
  if (shownId !== undefined && visited.at(-1) !== shownId)
    setVisited([...visited.filter((id) => id !== shownId), shownId]);
  if (view === null) return null;
  return (
    <div
      ref={root}
      className={cn(
        "group/workspace @container/workspace h-full min-w-0 bg-background text-foreground",
        className,
      )}
    >
      <NarrowNotice />
      <Announcer snapshot={snapshot} asks={asks} />
      <div className="grid h-full min-h-0 grid-rows-[52px_minmax(0,1fr)] @max-[1023px]/workspace:hidden">
        <WorkspaceTopBar
          model={model}
          view={view}
          theme={theme}
          onThemeChange={onThemeChange}
          picker={{ isOpen: isPickerOpen, onOpenChange: setPickerOpen }}
        />
        <div className={cn("grid min-h-0", COLUMNS)}>
          <LeftPanel
            model={model}
            view={view}
            visited={visited}
            panelView={panelView}
            onPanelViewChange={setPanelView}
          />
          {model.isFinding && (
            <InspirationGallery
              finds={finds}
              askReferences={askBox.references}
              onClose={() => {
                finds.close();
                model.setFinding(false);
                model.findButton.current?.focus();
              }}
              className="col-2"
            />
          )}
          {/* Hidden, not unmounted, while Find inspiration covers it, so it keeps its place. */}
          <div hidden={model.isFinding} className="contents">
            <Canvas model={model} view={view} />
          </div>
        </div>
      </div>
      {/* Last, so Tab reaches it after the buttons it is about. */}
      <Toast note={toast.note} onDismiss={toast.dismiss} onReturnFocus={toast.returnFocus} />
    </div>
  );
}
