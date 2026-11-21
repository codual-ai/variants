import type { Keep, Platform, Selection } from "@variance/core/browser";
import { useEffect, useRef, useState } from "react";
import { type AskSubject, scopeLabel } from "../ask-summary.js";
import { AsksPanel } from "../asks/asks-panel.js";
import { Composer } from "../asks/composer.js";
import { FirstRun, type Suggestion } from "../asks/first-run.js";
import { DEFAULT_KEEP, REFINEMENT_ASKS, REFINEMENT_KEEP, type Refinement } from "../keep.js";
import { Stage } from "../stage/stage.js";
import { ModeToggle, SelectorButton } from "../top-bar/ask-tools.js";
import { KeepControl } from "../top-bar/keep-control.js";
import { ScreenPicker } from "../top-bar/screen-picker.js";
import { type Theme, TopBar } from "../top-bar/top-bar.js";
import { TreeDrawer } from "../tree/tree-drawer.js";
import { VariantsPanel } from "../tree/variants-panel.js";
import type { AppScreen, AskMode, Mode, VarianceSource } from "../types.js";
import { cn } from "../ui/cn.js";
import { useVarianceSnapshot } from "../use-variance.js";
import { isSkipped } from "../variant-state.js";
import { NarrowNotice } from "./narrow-notice.js";
import { SelectedRow } from "./selected-row.js";
import { shortcutsHandler } from "./shortcuts.js";

// The core selection schema takes a flow of 2 to 6 screens.
const MIN_FLOW_SCREENS = 2;
const DEFAULT_COUNT = 3;
/** From this width the tree has its own column (the `@min-[1280px]/workspace` classes). */
const WIDE_WORKSPACE = 1280;

interface AskOptions {
  readonly text: string;
  readonly keep: Keep;
  /** The whole screen or flow, or the selected part. */
  readonly on: AskSubject;
  readonly how?: AskMode;
  readonly refinement?: Refinement | null;
}

export interface VarianceWorkspaceProps {
  readonly source: VarianceSource;
  readonly theme: Theme;
  readonly onThemeChange: (theme: Theme) => void;
  readonly className?: string;
}

/** The whole Variance window: asks on the left, the phone in the middle, the variants tree on the right. */
export function VarianceWorkspace({ source, theme, onThemeChange, className }: VarianceWorkspaceProps) {
  const snapshot = useVarianceSnapshot(source);
  const { tree, details, asks, project } = snapshot;
  const [mode, setMode] = useState<Mode>(() =>
    project.screens.find((each) => each.id === snapshot.screen)?.kind === "flow" ? "flow" : "screen",
  );
  const [keep, setKeep] = useState<Keep>(() => asks.at(-1)?.keep ?? DEFAULT_KEEP);
  const [chosenPlatform, setPlatform] = useState<Platform>("ios");
  const [previewing, setPreviewing] = useState<string | null>(null);
  const [isSelecting, setSelecting] = useState(false);
  const [part, setPart] = useState<Selection | null>(null);
  const [isKeepOpen, setKeepOpen] = useState(false);
  const [isPickerOpen, setPickerOpen] = useState(false);
  const [isTreeOpen, setTreeOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const composerInput = useRef<HTMLTextAreaElement>(null);
  // After an action that removes or disables the control it came from, focus goes to the ask box.
  const focusComposer = () => composerInput.current?.focus();
  // The drawer is only for narrow widths; once the tree has its own column again, close it.
  useEffect(() => {
    const element = root.current;
    if (!isTreeOpen || element === null) return;
    const observer = new ResizeObserver(([entry]) => {
      if ((entry?.contentRect.width ?? 0) >= WIDE_WORKSPACE) setTreeOpen(false);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [isTreeOpen]);
  const [askMode, setAskMode] = useState<AskMode>("explore");
  const [count, setCount] = useState(DEFAULT_COUNT);
  const onKeyDown = shortcutsHandler({
    onSelector: () => setSelecting((on) => !on),
    onLeaveSelector: () => setSelecting(false),
    onPicker: () => setPickerOpen((on) => !on),
  });

  // A previewed variant that is later skipped falls back to the current one, so its actions are never offered.
  const previewed = tree.variants.find((variant) => variant.id === previewing);
  const current = tree.variants.find((variant) => variant.id === tree.current);
  const shown = [previewed, current, tree.variants[0]].find(
    (variant) => variant !== undefined && (variant.parent === null || !isSkipped(variant)),
  );
  if (shown === undefined) return null;
  const shownDetails = details[shown.id];
  const platform = shown.platforms.includes(chosenPlatform)
    ? chosenPlatform
    : (shown.platforms[0] ?? chosenPlatform);
  const screens = shownDetails?.screens[platform] ?? [];
  const region =
    part?.kind === "part" && part.screen === screens[0]?.id
      ? screens[0].regions.find((each) => each.id === part.part)
      : undefined;
  const subject: AskSubject = region === undefined ? { kind: mode } : { kind: "part", label: region.label };
  // With fewer screens than a flow needs, a whole-flow ask is about the one screen shown.
  const wholeOf = (subjectMode: Mode): Selection =>
    subjectMode === "flow" && screens.length >= MIN_FLOW_SCREENS
      ? { kind: "flow", screens: screens.map((screen) => screen.id) }
      : { kind: "screen", screen: screens[0]?.id ?? snapshot.screen };
  // A flow's id is not a screen, so with nothing drawn for a flow there is nothing to ask about yet.
  const isOpenFlow = project.screens.find((each) => each.id === snapshot.screen)?.kind === "flow";
  const unavailable = isOpenFlow && screens.length === 0 ? "This flow has no screens to preview yet." : null;
  const from = shown.id;
  const isOriginal = shown.parent === null;

  const ask = ({ text, keep: withKeep, on, how = "explore", refinement = null }: AskOptions) => {
    const selection =
      on.kind === "part" && part !== null ? part : wholeOf(on.kind === "flow" ? "flow" : "screen");
    const request = { text, refinement, from, selection, keep: withKeep };
    source.ask(how === "refine" ? { ...request, mode: how } : { ...request, mode: how, count });
    setSelecting(false);
    setPart(null);
  };
  const refine = (refinement: Refinement) => {
    const presetKeep = REFINEMENT_KEEP[refinement];
    setKeep(presetKeep);
    if (shown.id !== tree.current) source.pick(shown.id);
    ask({ text: REFINEMENT_ASKS[refinement], keep: presetKeep, on: { kind: mode }, refinement });
  };
  const suggest = (suggestion: Suggestion) => {
    setKeep(suggestion.keep);
    setMode(suggestion.mode);
    ask({ text: suggestion.text, keep: suggestion.keep, on: { kind: suggestion.mode } });
    focusComposer();
  };
  const openScreen = (screen: AppScreen) => {
    source.open(screen.id);
    setMode(screen.kind);
    setPreviewing(null);
    setPart(null);
  };
  const shownName = shownDetails?.name ?? shown.id;
  const variantsPanel = (
    <VariantsPanel
      tree={tree}
      details={details}
      asks={asks}
      platform={platform}
      previewing={shown.id}
      onPreview={setPreviewing}
      count={count}
    />
  );
  const screenName = project.screens.find((each) => each.id === snapshot.screen)?.name ?? snapshot.screen;

  return (
    <div
      ref={root}
      className={cn("@container/workspace h-full min-w-0 bg-background text-foreground", className)}
    >
      <NarrowNotice />
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the workspace's shortcuts act only while focus is inside it */}
      <div
        onKeyDown={onKeyDown}
        className="grid h-full min-h-0 grid-rows-[52px_minmax(0,1fr)] @max-[1023px]/workspace:hidden"
      >
        <TopBar
          project={project}
          theme={theme}
          onThemeChange={onThemeChange}
          treeToggle={
            <TreeDrawer isOpen={isTreeOpen} onOpenChange={setTreeOpen}>
              {variantsPanel}
            </TreeDrawer>
          }
          picker={
            <ScreenPicker
              screens={project.screens}
              current={snapshot.screen}
              onOpen={openScreen}
              isOpen={isPickerOpen}
              onOpenChange={setPickerOpen}
            />
          }
        >
          <ModeToggle mode={mode} onModeChange={setMode} />
          <SelectorButton isSelecting={isSelecting} onSelectingChange={setSelecting} />
          <KeepControl keep={keep} onKeepChange={setKeep} isOpen={isKeepOpen} onOpenChange={setKeepOpen} />
        </TopBar>
        <div className="grid min-h-0 grid-cols-[392px_minmax(0,1fr)] @min-[1280px]/workspace:grid-cols-[392px_minmax(0,1fr)_360px]">
          <AsksPanel
            tree={tree}
            details={details}
            asks={asks}
            previewing={shown.id}
            onPreview={setPreviewing}
            firstRun={<FirstRun count={count} onSuggest={suggest} />}
          >
            <Composer
              inputRef={composerInput}
              unavailable={unavailable}
              subject={subject}
              keep={keep}
              placeholder={placeholderFor(askMode, isOriginal ? screenName : `“${shownName}”`, isOriginal)}
              askMode={askMode}
              onAskModeChange={setAskMode}
              count={count}
              onCountChange={setCount}
              isSelecting={isSelecting}
              onClearPart={() => setPart(null)}
              wholeScope={scopeLabel({ kind: mode })}
              onAsk={(text) => ask({ text, keep, on: subject, how: askMode })}
              onOpenKeep={() => setKeepOpen(true)}
            >
              {!isOriginal && (
                <SelectedRow
                  variant={shown}
                  snapshot={snapshot}
                  platform={platform}
                  mode={mode}
                  onUse={() => {
                    source.use(shown.id);
                    focusComposer();
                  }}
                  onPick={() => {
                    source.pick(shown.id);
                    focusComposer();
                  }}
                  onRefine={refine}
                />
              )}
            </Composer>
          </AsksPanel>
          <Stage
            variant={shown}
            details={shownDetails}
            platform={platform}
            onPlatformChange={setPlatform}
            isSelecting={isSelecting}
            selection={part}
            onSelect={(selection) => {
              setPart(selection);
              setSelecting(false);
              focusComposer();
            }}
          />
          <div className="hidden min-h-0 min-w-0 @min-[1280px]/workspace:flex">{variantsPanel}</div>
        </div>
      </div>
    </div>
  );
}

function placeholderFor(askMode: AskMode, name: string, isOriginal: boolean): string {
  if (askMode === "refine") return `Describe a change to ${name}…`;
  return isOriginal ? `Ask for variants of ${name}…` : `Ask for variants from ${name}…`;
}
