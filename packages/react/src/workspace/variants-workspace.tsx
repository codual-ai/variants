import type { Platform, Reference, Selection } from "@codual/variants-core/browser";
import { useEffect, useRef, useState } from "react";
import { scopeLabel } from "../ask-summary.js";
import { DRAWN_AREA, selectedAreaOf, withDrawnArea } from "../asks/area-ask.js";
import { type AskPreset, quickAskText, suggestionPreset, useAskDraft } from "../asks/ask-draft.js";
import { Composer } from "../asks/composer.js";
import { CurrentIntro } from "../asks/current-intro.js";
import { DetailsPanel } from "../asks/details-panel.js";
import { useAskReferences } from "../asks/references.js";
import { VariantActions } from "../asks/variant-actions.js";
import { InspirationGallery } from "../finds/inspiration-gallery.js";
import { useFinds } from "../finds/use-finds.js";
import type { QuickAsk } from "../fixed.js";
import { withoutSkipped } from "../shown-asks.js";
import { Stage } from "../stage/stage.js";
import { ModeToggle, SelectorButton } from "../top-bar/ask-tools.js";
import { FixedControl } from "../top-bar/fixed-control.js";
import { ScreenPicker } from "../top-bar/screen-picker.js";
import { type Theme, TopBar } from "../top-bar/top-bar.js";
import { TreeDrawer } from "../tree/tree-drawer.js";
import { VariantsPanel } from "../tree/variants-panel.js";
import { versionsOf } from "../tree/versions.js";
import type { AppScreen, AskMode, Mode, Rect, Suggestion, VariantsSource } from "../types.js";
import { cn } from "../ui/cn.js";
import { useVariantsSnapshot } from "../use-variants.js";
import { isSkipped, previewStatus } from "../variant-state.js";
import { Announcer } from "./announcer.js";
import { NarrowNotice } from "./narrow-notice.js";
import { usePendingAction } from "./pending-action.js";
import { askFrom } from "./send-ask.js";
import { shortcutsHandler } from "./shortcuts.js";
import { nearestWithPicture } from "./shown-variant.js";
import { roundmatesOf, siblingsOf } from "./siblings.js";
import { useIsWide } from "./use-is-wide.js";

// The core selection schema takes a flow of 2 to 6 screens.
const MIN_FLOW_SCREENS = 2;
const DEFAULT_COUNT = 3;
/** From this width the tree has its own column; narrower, it opens as a drawer. */
const WIDE_WORKSPACE = 1280;
/** Asks can't cover a flow yet: the Screen / Flow toggle stays hidden and every ask is about one screen. */
const IS_FLOW_ASKING_READY = false;
const QUICK_ASK_CHIPS: readonly QuickAsk[] = ["new-concepts", "new-designs"];
/** The Details column's width is set once, as a variable both layouts read. */
const DETAILS_COLUMN = "[--details-column:clamp(340px,28vw,440px)]";
const COLUMNS = {
  wide: "grid-cols-[var(--details-column)_minmax(0,1fr)_360px]",
  narrow: "grid-cols-[var(--details-column)_minmax(0,1fr)]",
} as const;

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
  // The area last dragged out with the Selector, while it is the selected part.
  const [drawn, setDrawn] = useState<Rect | null>(null);
  const [isFixedOpen, setFixedOpen] = useState(false);
  const [isPickerOpen, setPickerOpen] = useState(false);
  const [isTreeOpen, setTreeOpen] = useState(false);
  const [chosenAskMode, setAskMode] = useState<AskMode>("explore");
  const [count, setCount] = useState(DEFAULT_COUNT);
  const draft = useAskDraft();
  const pending = usePendingAction(snapshot);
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
  const retryPreview = source.retryPreview?.bind(source);
  const stopAsk = source.stop?.bind(source);
  const undoUse = source.undoUse?.bind(source);

  const asks = withoutSkipped(snapshot.asks, tree);
  // A previewed variant that is later skipped falls back to the current one, so its actions are never offered.
  const previewed = tree.variants.find((variant) => variant.id === previewing);
  const current = tree.variants.find((variant) => variant.id === tree.current);
  const remembered = [previewed, current, tree.variants[0]].find(
    (variant) => variant !== undefined && (variant.parent === null || !isSkipped(variant)),
  );
  // Until something is picked, the phone opens on a real picture: the remembered variant's, or its nearest ancestor's.
  const shown =
    previewing === null && remembered !== undefined
      ? nearestWithPicture(tree, details, remembered, chosenPlatform)
      : remembered;
  const shownId = shown?.id;
  // The base: the variant the person continues from, which every ask grows from; the current screen until then.
  const base = current ?? tree.variants[0];
  const isShownBase = shownId !== undefined && shownId === base?.id;
  const openScreenId = snapshot.screen;
  const roundmates = shownId === undefined ? [] : roundmatesOf(asks, tree, shownId);
  const onKeyDown = shortcutsHandler({
    onSelector: () => !isFinding && isShownBase && setSelecting((on) => !on),
    onEscape: () => (isSelecting ? setSelecting(false) : setPart(null)),
    onPicker: () => setPickerOpen((on) => !on),
    onStep: (step) => {
      const next = shownId === undefined ? undefined : roundmates[roundmates.indexOf(shownId) + step];
      if (next !== undefined) setPreviewing(next);
    },
  });
  useEffect(() => {
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onKeyDown]);
  // Asks from outside the page, such as the chat, grow from the variant the page shows.
  useEffect(() => {
    if (shownId !== undefined) source.view(openScreenId, shownId);
  }, [source, openScreenId, shownId]);
  if (shown === undefined || base === undefined) return null;
  const hasBase = base.parent !== null;
  // Refine changes the base itself, so there is nothing to refine before you continue from a variant.
  const askMode = hasBase ? chosenAskMode : "explore";
  const platform = shown.platforms.includes(chosenPlatform)
    ? chosenPlatform
    : (shown.platforms[0] ?? chosenPlatform);
  const isDrawnSelected = part?.kind === "part" && part.part === DRAWN_AREA;
  const shownDetails = withDrawnArea(details[shown.id], platform, isDrawnSelected ? drawn : null);
  const screens = shownDetails?.screens[platform] ?? [];
  const regions = screens[0]?.regions ?? [];
  // With fewer screens than a flow needs, a whole-flow ask is about the one screen shown.
  const wholeOf = (subject: Mode): Selection =>
    subject === "flow" && IS_FLOW_ASKING_READY && screens.length >= MIN_FLOW_SCREENS
      ? { kind: "flow", screens: screens.map((screen) => screen.id) }
      : { kind: "screen", screen: screens[0]?.id ?? snapshot.screen };
  const isPartShown =
    isShownBase &&
    part?.kind === "part" &&
    part.screen === screens[0]?.id &&
    regions.some((region) => region.id === part.part);
  const selection = isPartShown ? part : wholeOf(mode);
  // A flow's id is not a screen, so with nothing drawn for a flow there is nothing to ask about yet.
  const isOpenFlow = project.screens.find((each) => each.id === snapshot.screen)?.kind === "flow";
  const unavailable = isOpenFlow && screens.length === 0 ? "This flow has no screens to preview yet." : null;
  const isOriginal = shown.parent === null;
  const baseName = hasBase ? (details[base.id]?.name ?? base.id) : "your current screen";

  const selectedArea = selectedAreaOf(selection, screens[0]);
  const ask = askFrom({
    source,
    from: base.id,
    count,
    screen: screens[0],
    whole: wholeOf(mode),
  });
  const askFromBox = (text: string, references: readonly Reference[], preset: AskPreset | null) => {
    if (!pending.start("ask", base.id)) return;
    setSelecting(false);
    setPart(null);
    if (preset === null) {
      ask({ text, fixed, selection, mode: askMode, quickAsk: null, references });
      return;
    }
    const isQuick = preset.quickAsk !== null;
    ask({
      text: isQuick ? quickAskText(preset, text) : text,
      fixed: preset.fixed,
      selection: isQuick ? selection : wholeOf(mode),
      mode: "explore",
      quickAsk: preset.quickAsk,
      references,
    });
  };
  const suggest = (suggestion: Suggestion) => {
    setMode(suggestion.mode);
    setAskMode("explore");
    draft.fill(suggestionPreset(suggestion));
    focusComposer();
  };
  const act = (kind: "use" | "undo", run: (variantId: string) => void) => {
    if (pending.start(kind, shown.id)) run(shown.id);
  };
  const running = asks.find((each) => each.seconds === null);
  const stopRunning =
    running === undefined || stopAsk === undefined
      ? null
      : {
          isStopping: pending.isWaitingFor("stop", running.id),
          onStop: () => {
            if (pending.start("stop", running.id)) stopAsk(running.id);
          },
        };
  const isSending = pending.isWaitingFor("ask");
  const showsChips = hasBase && draft.text === "" && running === undefined && !isSending;
  const quickAskChips = showsChips ? QUICK_ASK_CHIPS : [];
  const versions = versionsOf(tree.variants[0]?.id ?? "", asks);
  const variantAction = pending.actionOf(shown.id);
  const diffUrlOf = (variantId: string) => (isOriginal ? undefined : source.diffUrl?.(variantId));
  const composerError = variantAction.kind === "failed" ? null : snapshot.error;
  const choosePart = (next: Selection | null) => {
    setPart(next);
    setSelecting(false);
    focusComposer();
  };
  const drawArea = (frame: Rect) => {
    setDrawn(frame);
    choosePart({ kind: "part", screen: screens[0]?.id ?? snapshot.screen, part: DRAWN_AREA });
  };
  const selectPart = (regionId: string) => {
    const screenId = screens[0]?.id ?? snapshot.screen;
    const isSelected = isPartShown && part.part === regionId;
    choosePart(isSelected ? null : { kind: "part", screen: screenId, part: regionId });
  };
  const openScreen = (screen: AppScreen) => {
    source.open(screen.id);
    setMode(screen.kind);
    setPreviewing(null);
    setPart(null);
  };
  const screenName = project.screens.find((each) => each.id === snapshot.screen)?.name ?? snapshot.screen;
  const variantsPanel = (
    <VariantsPanel
      tree={tree}
      details={details}
      asks={asks}
      platform={platform}
      previewing={shown.id}
      base={base.id}
      onPreview={setPreviewing}
      onRetryPreview={retryPreview}
      count={count}
    />
  );

  return (
    <div
      ref={root}
      className={cn("@container/workspace h-full min-w-0 bg-background text-foreground", className)}
    >
      <NarrowNotice />
      <Announcer snapshot={snapshot} asks={asks} />
      <div className="grid h-full min-h-0 grid-rows-[52px_minmax(0,1fr)] @max-[1023px]/workspace:hidden">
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
          <SelectorButton
            isSelecting={isSelecting}
            onSelectingChange={setSelecting}
            disabled={isFinding || !isShownBase}
            sections={{
              regions,
              selectedId: isPartShown ? part.part : undefined,
              onChoose: (region) => selectPart(region.id),
            }}
          />
          <FixedControl
            fixed={fixed}
            scope={selection.kind}
            onFixedChange={source.fix}
            isOpen={isFixedOpen}
            onOpenChange={setFixedOpen}
          />
        </TopBar>
        <div className={cn("grid min-h-0", DETAILS_COLUMN, isWide ? COLUMNS.wide : COLUMNS.narrow)}>
          <DetailsPanel
            tree={tree}
            details={details}
            asks={asks}
            versions={versions}
            shown={shown}
            base={base.id}
            onPreview={setPreviewing}
            stop={stopRunning}
            actions={
              <VariantActions
                variant={shown}
                name={shownDetails?.name ?? shown.id}
                nameOf={(id) => details[id]?.name ?? id}
                status={previewStatus(shown, shownDetails, platform)}
                used={snapshot.used}
                action={variantAction}
                diffUrl={diffUrlOf(shown.id)}
                onUse={() => act("use", (id) => source.use(id))}
                isBase={isShownBase}
                onContinue={() => source.pick(shown.id)}
                onUndo={undoUse && (() => act("undo", undoUse))}
                onRedraw={retryPreview && (() => retryPreview(shown.id))}
                siblings={siblingsOf(roundmates, shown.id, setPreviewing)}
              />
            }
            current={
              <CurrentIntro
                screenName={screenName}
                count={count}
                suggestions={snapshot.suggestions}
                onSuggest={suggest}
              />
            }
          >
            <Composer
              draft={draft}
              onControlFocus={() => setSelecting(false)}
              quickAsks={quickAskChips}
              fromName={baseName}
              canRefine={hasBase}
              running={stopRunning}
              isSending={pending.isWaiting}
              inputRef={composerInput}
              unavailable={unavailable}
              selection={selection}
              scope={scopeLabel(selection, regions)}
              fixed={fixed}
              placeholder={askMode === "refine" ? "What should change?" : "What should the variants try?"}
              askMode={askMode}
              onAskModeChange={setAskMode}
              count={count}
              onCountChange={setCount}
              isSelecting={isSelecting}
              area={selectedArea}
              onClearPart={() => setPart(null)}
              wholeScope={scopeLabel(wholeOf(mode), regions)}
              onAsk={(text, references) => askFromBox(text, references, draft.preset)}
              onOpenFixed={() => {
                setSelecting(false);
                setFixedOpen(true);
              }}
              askReferences={askReferences}
              findButtonRef={findButton}
              {...(source.find !== undefined && {
                onFindInspiration: () => {
                  setFinding(true);
                  setSelecting(false);
                },
              })}
            >
              {composerError !== null && (
                <p role="alert" className="border-b border-border bg-muted/50 px-3 py-2 text-variants-meta">
                  {composerError}
                </p>
              )}
            </Composer>
          </DetailsPanel>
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
              onRetryPreview={retryPreview && (() => retryPreview(shown.id))}
              variant={shown}
              details={shownDetails}
              platform={platform}
              onPlatformChange={setPlatform}
              diffUrl={diffUrlOf(shown.id)}
              isSelecting={isSelecting}
              selection={part}
              onSelect={choosePart}
              onDraw={drawArea}
            />
            {isWide && <div className="flex min-h-0 min-w-0">{variantsPanel}</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
