import type { Platform, Selection, Variant } from "@codual/variants-core/browser";
import { readableScreenName, readableScreenNames } from "../screen-name.js";
import type { Mode, VariantsSnapshot } from "../types.js";
import { canPreview } from "../variant-state.js";
import type { SelectionState } from "./use-selection.js";

// The core selection schema takes a flow of 2 to 6 screens.
const MIN_FLOW_SCREENS = 2;
/** Asks can't cover a flow yet: the Screen / Flow toggle stays hidden and every ask is about one screen. */
export const IS_FLOW_ASKING_READY = false;
/** How the ask box names your current screen as where an ask grows from. */
const CURRENT_SCREEN = "your current screen";
const NO_FLOW_SCREENS = "This flow has no screens to preview yet.";
export const STILL_DRAFTING = "Wait for this variant to be drafted, or show another one.";

interface ShownViewInput {
  readonly snapshot: VariantsSnapshot;
  /** The variant on the phone. */
  readonly phone: string;
  /** Where the round being edited started; `null` when none is. */
  readonly editedFrom: string | null;
  readonly chosenPlatform: Platform;
  readonly selector: SelectionState;
  readonly mode: Mode;
}

/**
 * What the workspace shows and asks about: the variant on the phone, and what the next ask grows from and is about.
 * That is the variant on the phone, or where the round being edited started. `null` before the tree has a variant.
 */
export function shownView({ snapshot, phone, editedFrom, chosenPlatform, selector, mode }: ShownViewInput) {
  const { tree, details, project } = snapshot;
  const variantOf = (id: string) => tree.variants.find((variant) => variant.id === id);
  const shown = variantOf(phone);
  const from = editedFrom === null ? shown : variantOf(editedFrom);
  if (shown === undefined || from === undefined) return null;
  const isFromShown = from.id === shown.id;
  const platform = platformFor(shown, chosenPlatform);
  const fromPlatform = platformFor(from, chosenPlatform);
  const fromDetails = selector.withDrawn(details[from.id], fromPlatform);
  const screens = fromDetails?.screens[fromPlatform] ?? [];
  const screen = screens[0];
  const screenId = screen?.id ?? snapshot.screen;
  // With fewer screens than a flow needs, a whole-flow ask is about the one screen shown.
  const whole: Selection =
    mode === "flow" && IS_FLOW_ASKING_READY && screens.length >= MIN_FLOW_SCREENS
      ? { kind: "flow", screens: screens.map((each) => each.id) }
      : { kind: "screen", screen: screenId };
  const part = selector.partOn(from.id, screen);
  const open = project.screens.find((each) => each.id === snapshot.screen);
  const screenName =
    readableScreenNames(project.screens).get(snapshot.screen) ?? readableScreenName(snapshot.screen);
  return {
    shown,
    from,
    /** Whether asks grow from the variant on the phone, so the Selector works on it. */
    isFromShown,
    /** What asks grow from, in words: a variant's name, or the screen's when that is your current screen. */
    fromName: from.parent === null ? screenName : (details[from.id]?.name ?? from.id),
    platform,
    shownDetails: isFromShown ? fromDetails : details[shown.id],
    screen,
    screenId,
    regions: screen?.regions ?? [],
    part,
    selection: part ?? whole,
    whole,
    // A flow's id is not a screen, so with nothing drawn for a flow there is nothing to ask about yet.
    unavailable: unavailable(from, open?.kind === "flow" && screens.length === 0),
    /** The open screen's name, as the screen list shows it. */
    screenName,
    /** What asks tell the agent the screen is called; none from a flow, whose asks are about one of its screens. */
    askedScreenName: open?.kind === "flow" ? undefined : screenName,
  };
}

export type ShownView = NonNullable<ReturnType<typeof shownView>>;

/** What an ask from a variant grows from, mid-sentence: its name, or "your current screen". */
export const nameOfStart = ({ tree, details }: VariantsSnapshot, from: string) =>
  tree.variants.find((variant) => variant.id === from)?.parent === null
    ? CURRENT_SCREEN
    : (details[from]?.name ?? from);

const platformFor = ({ platforms }: Variant, chosen: Platform) =>
  platforms.includes(chosen) ? chosen : (platforms[0] ?? chosen);

/** Why asking isn't possible right now; `null` when it is. */
function unavailable(from: Variant, isEmptyFlow: boolean): string | null {
  if (isEmptyFlow) return NO_FLOW_SCREENS;
  return canPreview(from) ? null : STILL_DRAFTING;
}
