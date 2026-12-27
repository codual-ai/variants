import { type Keep, MAX_SCREEN_NAME, type Reference, type Selection } from "@codual/variants-core/browser";
import { describeArea, selectedAreaOf } from "../asks/area-ask.js";
import type { ActionOutcome, AskMode, PreviewScreen, Suggestion, VariantsSource } from "../types.js";

export interface AskOptions {
  readonly text: string;
  readonly fixed: Keep;
  readonly selection: Selection;
  readonly mode: AskMode;
  /** Whether `fixed` is for this ask alone. */
  readonly keepOnce?: true;
  readonly references?: readonly Reference[];
}

interface Asker {
  readonly source: VariantsSource;
  /** The variant the ask grows from. */
  readonly from: string;
  /** How many variants an Explore ask makes. */
  readonly count: number;
  /** Its screen, whose parts an ask can be about. */
  readonly screen: PreviewScreen | undefined;
  /** What the ask is about when a selected area can't be named: the whole screen or flow. */
  readonly whole: Selection;
  /** What the page calls the screen; undefined when asks don't say. */
  readonly screenName: string | undefined;
}

/**
 * The screen's name as the page shows it, sent with an ask so its agent can tell whether the ask is about it; one
 * empty or too long to send is left out.
 */
export function namedScreen(screenName: string | undefined): { screenName?: string } {
  const name = screenName?.trim() ?? "";
  return name === "" || name.length > MAX_SCREEN_NAME ? {} : { screenName: name };
}

/**
 * Sends an ask. One about an area the code doesn't name is sent once the area is described in words.
 */
export function askFrom({ source, from, count, screen, whole, screenName }: Asker) {
  const send = (options: AskOptions): Promise<ActionOutcome> | undefined => {
    const request = {
      text: options.text,
      quickAsk: null,
      from,
      selection: options.selection,
      ...namedScreen(screenName),
      keep: options.fixed,
      ...(options.keepOnce && { keepOnce: options.keepOnce }),
      ...(options.references !== undefined &&
        options.references.length > 0 && { references: options.references }),
    };
    return source.ask(
      options.mode === "refine" ? { ...request, mode: "refine" } : { ...request, mode: "explore", count },
    );
  };
  return (options: AskOptions): Promise<ActionOutcome | undefined> | undefined => {
    const area = selectedAreaOf(options.selection, screen);
    if (area === undefined || area.region.inCode) return send(options);
    return describeArea(options, area, whole).then<ActionOutcome | undefined>(send);
  };
}

/** What the ask box sends: its words, its references, and the starter ask filled in, if any. */
interface BoxContents {
  readonly text: string;
  readonly references: readonly Reference[];
  readonly preset: Suggestion | null;
}

/** What the ask box asks about when no starter ask is filled in: Fixed, the selection, and Explore or Refine. */
interface BoxSettings {
  readonly fixed: Keep;
  /** Whether `fixed` is for this ask alone, as an edited round's. */
  readonly isOnce: boolean;
  readonly selection: Selection;
  readonly mode: AskMode;
}

/** The ask the box sends: as set, or a starter ask's, which explores with its own locks. */
export function boxAsk({ text, references, preset }: BoxContents, settings: BoxSettings): AskOptions {
  const { selection } = settings;
  const { fixed, isOnce, mode } = settings;
  if (preset === null) return { text, references, fixed, ...(isOnce && { keepOnce: true }), selection, mode };
  return { text, references, fixed: preset.fixed, keepOnce: true, selection, mode: "explore" };
}
