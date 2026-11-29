import type { Keep, Platform, Reference, Selection } from "@codual/variants-core/browser";
import { useEffect, useRef, useState } from "react";
import { scopeLabel } from "../ask-summary.js";
import { AsksPanel } from "../asks/asks-panel.js";
import { Composer } from "../asks/composer.js";
import { FirstRun } from "../asks/first-run.js";
import { useAskReferences } from "../asks/references.js";
import { InspirationGallery } from "../finds/inspiration-gallery.js";
import { useFinds } from "../finds/use-finds.js";
import { QUICK_ASKS, type QuickAsk } from "../fixed.js";
import { withoutSkipped } from "../shown-asks.js";
import { Stage } from "../stage/stage.js";
import { ModeToggle, SelectorButton } from "../top-bar/ask-tools.js";
import { FixedControl } from "../top-bar/fixed-control.js";
import { ScreenPicker } from "../top-bar/screen-picker.js";
import { type Theme, TopBar } from "../top-bar/top-bar.js";
import { TreeDrawer } from "../tree/tree-drawer.js";
import { VariantsPanel } from "../tree/variants-panel.js";
import type { AppScreen, AskMode, Mode, Suggestion, VariantsSource } from "../types.js";
import { cn } from "../ui/cn.js";
import { useVariantsSnapshot } from "../use-variants.js";
import { isSkipped } from "../variant-state.js";
import { NarrowNotice } from "./narrow-notice.js";
import { SelectedRow } from "./selected-row.js";
import { shortcutsHandler } from "./shortcuts.js";
import { useIsWide } from "./use-is-wide.js";

// The core selection schema takes a flow of 2 to 6 screens.
const MIN_FLOW_SCREENS = 2;
const DEFAULT_COUNT = 3;
/** From this width the tree has its own column; narrower, it opens as a drawer. */
const WIDE_WORKSPACE = 1280;
/** Asks can't cover a flow yet: the Screen / Flow toggle stays hidden and every ask is about one screen. */
const IS_FLOW_ASKING_READY = false;

interface AskOptions {
  readonly text: string;
  readonly fixed: Keep;
  readonly selection: Selection;
  readonly mode: AskMode;
  readonly quickAsk: QuickAsk | null;
  readonly references?: readonly Reference[];
}

export interface VariantsWorkspaceProps {
  readonly source: VariantsSource;
  readonly theme: Theme;
  readonly onThemeChange: (theme: Theme) => void;
  readonly className?: string;
}

/** The whole Codual Variants window: asks on the left, the phone in the middle, the variants tree on the right. */
export function VariantsWorkspace({ source, theme, onThemeChange, className }: VariantsWorkspaceProps) {
  const snapshot = useVariantsSnapshot(source);
  const { tree, details, project, fixed } = snapshot;
  const [mode, setMode] = useState<Mode>(() =>
    project.screens.find((each) => each.id === snapshot.screen)?.kind === "flow" ? "flow" : "screen",
  );
  const [chosenPlatform, setPlatform] = useState<Platform>("ios");
  const [previewing, setPreviewing] = useState<string | null>(null);
  const [isSelecting, setSelecting] = useState(false);
  const [part, setPart] = useState<Selection | null>(null);
  const [isFixedOpen, setFixedOpen] = useState(false);
  const [isPickerOpen, setPickerOpen] = useState(false);
  const [isTreeOpen, setTreeOpen] = useState(false);
  const [askMode, setAskMode] = useState<AskMode>("explore");
  const [count, setCount] = useState(DEFAULT_COUNT);
  const askReferences = useAskReferences();
  const [isFinding, setFinding] = useState(false);
  const finds = useFinds(source);
  const root = useRef<HTMLDivElement>(null);
  const composerInput = useRef<HTMLTextAreaElement>(null);
  const findButton = useRef<HTMLButtonElement>(null);
  const isWide = useIsWide(root, WIDE_WORKSPACE);
  // The drawer is for narrow widths only: once wide, it counts as closed, so narrowing again doesn't reopen it.
  if (isWide && isTreeOpen) setTreeOpen(false);
  // After an action that removes or disables the control it came from, focus goes to the ask box.
  const focusComposer = () => composerInput.current?.focus();
  const onKeyDown = shortcutsHandler({
    onSelector: () => !isFinding && setSelecting((on) => !on),
    onLeaveSelector: () => setSelecting(false),
    onPicker: () => setPickerOpen((on) => !on),
  });

  const asks = withoutSkipped(snapshot.asks, tree);
  // A previewed variant that is later skipped falls back to the current one, so its actions are never offered.
  const previewed = tree.variants.find((variant) => variant.id === previewing);
  const current = tree.variants.find((variant) => variant.id === tree.current);
  const shown = [previewed, current, tree.variants[0]].find(
    (variant) => variant !== undefined && (variant.parent === null || !isSkipped(variant)),
  );
  const shownId = shown?.id;
  const openScreenId = snapshot.screen;
  // Asks from outside the page, such as the chat, grow from the variant the page shows.
  useEffect(() => {
    if (shownId !== undefined) source.view(openScreenId, shownId);
  }, [source, openScreenId, shownId]);
  if (shown === undefined) return null;
  const shownDetails = details[shown.id];
  const platform = shown.platforms.includes(chosenPlatform)
    ? chosenPlatform
    : (shown.platforms[0] ?? chosenPlatform);
  const screens = shownDetails?.screens[platform] ?? [];
  const regions = screens[0]?.regions ?? [];
  // With fewer screens than a flow needs, a whole-flow ask is about the one screen shown.
  const wholeOf = (subject: Mode): Selection =>
    subject === "flow" && IS_FLOW_ASKING_READY && screens.length >= MIN_FLOW_SCREENS
      ? { kind: "flow", screens: screens.map((screen) => screen.id) }
      : { kind: "screen", screen: screens[0]?.id ?? snapshot.screen };
  const isPartShown =
    part?.kind === "part" &&
    part.screen === screens[0]?.id &&
    regions.some((region) => region.id === part.part);
  const selection = isPartShown ? part : wholeOf(mode);
  // A flow's id is not a screen, so with nothing drawn for a flow there is nothing to ask about yet.
  const isOpenFlow = project.screens.find((each) => each.id === snapshot.screen)?.kind === "flow";
  const unavailable = isOpenFlow && screens.length === 0 ? "This flow has no screens to preview yet." : null;
  const isOriginal = shown.parent === null;

  // Every ask grows from the variant on the phone, so that variant is picked first, whichever way the ask came.
  const ask = (options: AskOptions) => {
    if (shown.id !== tree.current) source.pick(shown.id);
    const request = {
      text: options.text,
      quickAsk: options.quickAsk,
      from: shown.id,
      selection: options.selection,
      ...(options.references !== undefined &&
        options.references.length > 0 && { references: options.references }),
    };
    source.ask(
      options.mode === "refine"
        ? { ...request, keep: options.fixed, mode: "refine" }
        : { ...request, keep: options.fixed, mode: "explore", count },
    );
    setSelecting(false);
    setPart(null);
  };
  const askQuick = (quickAsk: QuickAsk) => {
    const preset = QUICK_ASKS[quickAsk];
    ask({ text: preset.text, fixed: preset.fixed, selection: wholeOf(mode), mode: "explore", quickAsk });
  };
  const suggest = (suggestion: Suggestion) => {
    setMode(suggestion.mode);
    ask({
      text: suggestion.text,
      fixed: suggestion.fixed,
      selection: wholeOf(suggestion.mode),
      mode: "explore",
      quickAsk: null,
    });
    focusComposer();
  };
  const openScreen = (screen: AppScreen) => {
    source.open(screen.id);
    setMode(screen.kind);
    setPreviewing(null);
    setPart(null);
  };
  const shownName = shownDetails?.name ?? shown.id;
  const screenName = project.screens.find((each) => each.id === snapshot.screen)?.name ?? snapshot.screen;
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
            isWide ? null : (
              <TreeDrawer isOpen={isTreeOpen} onOpenChange={setTreeOpen}>
                {variantsPanel}
              </TreeDrawer>
            )
          }
          picker={
            <ScreenPicker
              screens={project.screens}
              unscanned={project.unscanned}
              current={snapshot.screen}
              onOpen={openScreen}
              isOpen={isPickerOpen}
              onOpenChange={setPickerOpen}
            />
          }
        >
          {IS_FLOW_ASKING_READY && <ModeToggle mode={mode} onModeChange={setMode} />}
          <SelectorButton isSelecting={isSelecting} onSelectingChange={setSelecting} disabled={isFinding} />
          <FixedControl
            fixed={fixed}
            scope={selection.kind}
            onFixedChange={source.fix}
            isOpen={isFixedOpen}
            onOpenChange={setFixedOpen}
          />
        </TopBar>
        <div
          className={cn(
            "grid min-h-0",
            isWide ? "grid-cols-[440px_minmax(0,1fr)_360px]" : "grid-cols-[440px_minmax(0,1fr)]",
          )}
        >
          <AsksPanel
            tree={tree}
            details={details}
            asks={asks}
            previewing={shown.id}
            onPreview={setPreviewing}
            firstRun={
              <FirstRun
                screenName={screenName}
                count={count}
                suggestions={snapshot.suggestions}
                onSuggest={suggest}
              />
            }
          >
            <Composer
              inputRef={composerInput}
              unavailable={unavailable}
              selection={selection}
              scope={scopeLabel(selection, regions)}
              fixed={fixed}
              placeholder={placeholderFor(askMode, isOriginal ? screenName : `“${shownName}”`, isOriginal)}
              askMode={askMode}
              onAskModeChange={setAskMode}
              count={count}
              onCountChange={setCount}
              isSelecting={isSelecting}
              onClearPart={() => setPart(null)}
              wholeScope={scopeLabel(wholeOf(mode), regions)}
              onAsk={(text, references) =>
                ask({ text, fixed, selection, mode: askMode, quickAsk: null, references })
              }
              onOpenFixed={() => setFixedOpen(true)}
              askReferences={askReferences}
              findButtonRef={findButton}
              {...(source.find !== undefined && {
                onFindInspiration: () => {
                  setFinding(true);
                  setSelecting(false);
                },
              })}
            >
              {snapshot.error !== null && (
                <p
                  role="alert"
                  className="border-b border-border bg-muted/50 px-3 py-2 text-xs leading-normal"
                >
                  {snapshot.error}
                </p>
              )}
              {!isOriginal && (
                <SelectedRow
                  variant={shown}
                  snapshot={snapshot}
                  platform={platform}
                  onUse={() => {
                    source.use(shown.id);
                    focusComposer();
                  }}
                  onQuickAsk={askQuick}
                />
              )}
            </Composer>
          </AsksPanel>
          {isFinding && (
            <InspirationGallery
              finds={finds}
              askReferences={askReferences}
              onClose={() => {
                finds.close();
                setFinding(false);
                findButton.current?.focus();
              }}
              className="col-[2/-1]"
            />
          )}
          {/* Hidden, not unmounted, while Find inspiration covers them, so they keep their place. */}
          <div hidden={isFinding} className="contents">
            <Stage
              variant={shown}
              details={shownDetails}
              platform={platform}
              onPlatformChange={setPlatform}
              isSelecting={isSelecting}
              selection={part}
              onSelect={(next) => {
                setPart(next);
                setSelecting(false);
                focusComposer();
              }}
            />
            {isWide && <div className="flex min-h-0 min-w-0">{variantsPanel}</div>}
          </div>
        </div>
      </div>
    </div>
  );
}

function placeholderFor(askMode: AskMode, name: string, isOriginal: boolean): string {
  if (askMode === "refine") return `Describe a change to ${name}…`;
  return isOriginal ? `Ask for variants of ${name}…` : `Ask for variants from ${name}…`;
}
