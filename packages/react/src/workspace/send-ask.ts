import type { Keep, Reference, Selection } from "@codual/variants-core/browser";
import { describeArea, selectedAreaOf } from "../asks/area-ask.js";
import { type AskPreset, quickAskText } from "../asks/ask-draft.js";
import type { QuickAsk } from "../fixed.js";
import type { ActionOutcome, AskMode, PreviewScreen, VariantsSource } from "../types.js";

export interface AskOptions {
  readonly text: string;
  readonly fixed: Keep;
  readonly selection: Selection;
  readonly mode: AskMode;
  readonly quickAsk: QuickAsk | null;
  readonly references?: readonly Reference[];
}

interface Asker {
  readonly source: VariantsSource;
  /** The base: the variant the person continues from, which every ask grows from. */
  readonly from: string;
  /** How many variants an Explore ask makes. */
  readonly count: number;
  /** The screen on the phone, whose parts an ask can be about. */
  readonly screen: PreviewScreen | undefined;
  /** What the ask is about when a selected area can't be named: the whole screen or flow. */
  readonly whole: Selection;
}

/**
 * Sends an ask from the base. An ask about an area the code doesn't name is sent once the area is described in words.
 */
export function askFrom({ source, from, count, screen, whole }: Asker) {
  const send = (options: AskOptions): Promise<ActionOutcome> | undefined => {
    const request = {
      text: options.text,
      quickAsk: options.quickAsk,
      from,
      selection: options.selection,
      keep: options.fixed,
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

/** What the ask box sends: its words, its references, and the chip filled in, if any. */
interface BoxContents {
  readonly text: string;
  readonly references: readonly Reference[];
  readonly preset: AskPreset | null;
}

/** What the ask box asks about when no chip is filled in: Fixed, the selection, the whole, and Explore or Refine. */
interface BoxSettings {
  readonly fixed: Keep;
  readonly selection: Selection;
  readonly whole: Selection;
  readonly mode: AskMode;
}

/**
 * The ask the box sends: as set, or a chip's, which explores and keeps its own Fixed. A quick ask's note follows
 * its words and keeps the selection; a suggestion is about the whole screen.
 */
export function boxAsk({ text, references, preset }: BoxContents, settings: BoxSettings): AskOptions {
  if (preset === null)
    return {
      text,
      references,
      fixed: settings.fixed,
      selection: settings.selection,
      mode: settings.mode,
      quickAsk: null,
    };
  const isQuick = preset.quickAsk !== null;
  return {
    text: isQuick ? quickAskText(preset, text) : text,
    references,
    fixed: preset.fixed,
    selection: isQuick ? settings.selection : settings.whole,
    mode: "explore",
    quickAsk: preset.quickAsk,
  };
}
