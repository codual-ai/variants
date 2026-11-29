import type { ReactNode } from "react";
import { ModeToggle, SelectorButton } from "../top-bar/ask-tools.js";
import { FixedControl } from "../top-bar/fixed-control.js";
import { ScreenPicker } from "../top-bar/screen-picker.js";
import { type Theme, TopBar } from "../top-bar/top-bar.js";
import type { AppScreen } from "../types.js";
import { IS_FLOW_ASKING_READY, type ShownView } from "./shown-view.js";
import type { WorkspaceModel } from "./use-workspace-model.js";

/** A popover the workspace opens from outside it as well: the picker with ⌘K, Fixed from the ask box. */
export interface Opened {
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
}

interface WorkspaceTopBarProps {
  readonly model: WorkspaceModel;
  readonly view: ShownView;
  readonly theme: Theme;
  readonly onThemeChange: (theme: Theme) => void;
  /** The tree's drawer toggle where the tree has no column; `null` where it has. */
  readonly treeToggle: ReactNode;
  readonly picker: Opened;
  readonly fixed: Opened;
}

/** The top bar: the screen picker, then the Selector and Fixed for the next ask. */
export function WorkspaceTopBar({
  model,
  view,
  theme,
  onThemeChange,
  treeToggle,
  picker,
  fixed,
}: WorkspaceTopBarProps) {
  const { source, snapshot, selector } = model;
  const { project } = snapshot;
  const { part } = view;
  const openScreen = (screen: AppScreen) => {
    source.open(screen.id);
    model.setMode(screen.kind);
    model.preview(null);
    selector.clear();
  };
  const selectPart = (regionId: string) => {
    selector.choose(part?.part === regionId ? null : { kind: "part", screen: view.screenId, part: regionId });
    model.focusComposer();
  };
  return (
    <TopBar
      project={project}
      theme={theme}
      onThemeChange={onThemeChange}
      treeToggle={treeToggle}
      picker={
        <ScreenPicker
          screens={project.screens}
          unscanned={project.unscanned}
          current={snapshot.screen}
          onOpen={openScreen}
          isOpen={picker.isOpen}
          onOpenChange={picker.onOpenChange}
        />
      }
    >
      {IS_FLOW_ASKING_READY && <ModeToggle mode={model.mode} onModeChange={model.setMode} />}
      <SelectorButton
        isSelecting={selector.isSelecting}
        onSelectingChange={selector.setSelecting}
        disabled={model.isFinding || !view.isShownBase}
        sections={{
          regions: view.regions,
          selectedId: part?.part,
          onChoose: (region) => selectPart(region.id),
        }}
      />
      <FixedControl
        fixed={snapshot.fixed}
        scope={view.selection.kind}
        onFixedChange={source.fix}
        isOpen={fixed.isOpen}
        onOpenChange={fixed.onOpenChange}
      />
    </TopBar>
  );
}
