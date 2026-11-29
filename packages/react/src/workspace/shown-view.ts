import type { Platform, Selection } from "@codual/variants-core/browser";
import type { Mode, VariantsSnapshot } from "../types.js";
import { shownAndBase } from "./shown-variant.js";
import { type SelectionState, shownPart } from "./use-selection.js";

// The core selection schema takes a flow of 2 to 6 screens.
const MIN_FLOW_SCREENS = 2;
/** Asks can't cover a flow yet: the Screen / Flow toggle stays hidden and every ask is about one screen. */
export const IS_FLOW_ASKING_READY = false;
/** How the ask box names your current screen as where an ask grows from. */
export const CURRENT_SCREEN = "your current screen";

interface ShownViewInput {
  readonly snapshot: VariantsSnapshot;
  readonly previewing: string | null;
  readonly chosenPlatform: Platform;
  readonly selector: SelectionState;
  readonly mode: Mode;
}

/**
 * What the workspace shows and asks about: the variant on the phone and its platform and screen, the base asks grow
 * from, and what the next ask is about. `null` before the tree has a variant.
 */
export function shownView({ snapshot, previewing, chosenPlatform, selector, mode }: ShownViewInput) {
  const { tree, details, project } = snapshot;
  const { shown, base } = shownAndBase(tree, details, previewing, chosenPlatform);
  if (shown === undefined || base === undefined) return null;
  const hasBase = base.parent !== null;
  const isShownBase = shown.id === base.id;
  const platform = shown.platforms.includes(chosenPlatform)
    ? chosenPlatform
    : (shown.platforms[0] ?? chosenPlatform);
  const shownDetails = selector.withDrawn(details[shown.id], platform);
  const screens = shownDetails?.screens[platform] ?? [];
  const screen = screens[0];
  const screenId = screen?.id ?? snapshot.screen;
  // With fewer screens than a flow needs, a whole-flow ask is about the one screen shown.
  const whole: Selection =
    mode === "flow" && IS_FLOW_ASKING_READY && screens.length >= MIN_FLOW_SCREENS
      ? { kind: "flow", screens: screens.map((each) => each.id) }
      : { kind: "screen", screen: screenId };
  const part = shownPart(selector.part, screen, isShownBase);
  const open = project.screens.find((each) => each.id === snapshot.screen);
  // A flow's id is not a screen, so with nothing drawn for a flow there is nothing to ask about yet.
  const unavailable =
    open?.kind === "flow" && screens.length === 0 ? "This flow has no screens to preview yet." : null;
  return {
    shown,
    base,
    hasBase,
    isShownBase,
    platform,
    shownDetails,
    screen,
    screenId,
    regions: screen?.regions ?? [],
    part,
    selection: part ?? whole,
    whole,
    unavailable,
    baseName: hasBase ? (details[base.id]?.name ?? base.id) : CURRENT_SCREEN,
    screenName: open?.name ?? snapshot.screen,
  };
}

export type ShownView = NonNullable<ReturnType<typeof shownView>>;
