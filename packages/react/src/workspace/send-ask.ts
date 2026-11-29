import type { Keep, Reference, Selection } from "@codual/variants-core/browser";
import { describeArea, selectedAreaOf } from "../asks/area-ask.js";
import type { QuickAsk } from "../fixed.js";
import type { AskMode, PreviewScreen, VariantsSource } from "../types.js";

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
  const send = (options: AskOptions) => {
    const request = {
      text: options.text,
      quickAsk: options.quickAsk,
      from,
      selection: options.selection,
      keep: options.fixed,
      ...(options.references !== undefined &&
        options.references.length > 0 && { references: options.references }),
    };
    source.ask(
      options.mode === "refine" ? { ...request, mode: "refine" } : { ...request, mode: "explore", count },
    );
  };
  return (options: AskOptions) => {
    const area = selectedAreaOf(options.selection, screen);
    if (area === undefined || area.region.inCode) send(options);
    else void describeArea(options, area, whole).then(send);
  };
}
