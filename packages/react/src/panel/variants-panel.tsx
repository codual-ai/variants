import type { ReactNode } from "react";
import type { WorkspaceModel } from "../workspace/use-workspace-model.js";
import { LeftPanel } from "./left-panel.js";

export interface VariantsPanelProps {
  /** From `useVariantsModel`, shared with whatever shows the phone. */
  readonly model: WorkspaceModel;
  /** A host's own control, first in the ask box's row of controls; a button there needs `type="button"`. */
  readonly accessory?: ReactNode;
  /** Whether Find inspiration shows, for a host that shows its gallery; off by default. */
  readonly canFind?: boolean;
  /** Whether the ask's line starts with a screen picker, for a host without one of its own; on by default. */
  readonly canPickScreen?: boolean;
  readonly className?: string;
}

/**
 * The rounds and their variants, or the thread, then the running ask and the ask box: the workspace's left panel, for
 * a host that shows the phone its own way. Nothing until the tree has a variant.
 */
export function VariantsPanel({
  model,
  accessory,
  canFind = false,
  canPickScreen = true,
  className,
}: VariantsPanelProps) {
  if (model.view === null) return null;
  return (
    <LeftPanel
      model={model}
      view={model.view}
      visited={model.panel.visited}
      panelView={model.panel.view}
      onPanelViewChange={model.panel.setView}
      accessory={accessory}
      canFind={canFind}
      canPickScreen={canPickScreen}
      className={className}
    />
  );
}
