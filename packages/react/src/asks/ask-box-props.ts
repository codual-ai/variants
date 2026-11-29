import type { Reference } from "@codual/variants-core/browser";
import type { RefObject } from "react";
import type { QuickAsk } from "../fixed.js";
import type { AskMode } from "../types.js";
import type { StopControl } from "./running-strip.js";

/** Explore or Refine, and how many variants an Explore ask makes. */
export interface AskModeControl {
  readonly askMode: AskMode;
  /** Whether there is a base to refine; before you continue from a variant, only Explore. */
  readonly canRefine: boolean;
  readonly onAskModeChange: (askMode: AskMode) => void;
  readonly count: number;
  readonly onCountChange: (count: number) => void;
}

/** What the next ask grows from: the base's name, the chips offered from it, and the box's hint. */
export interface AskFrom {
  /** The base's name: a variant's, or "your current screen". */
  readonly name: string;
  /** The chips offered above the box; none hides the row. */
  readonly quickAsks: readonly QuickAsk[];
  readonly placeholder: string;
}

/** Whether an ask can be sent now, and what sends it. */
export interface AskSending {
  /** The ask running on this screen, which the send button stops whatever is typed. */
  readonly running: StopControl | null;
  /** An ask was just sent and hasn't shown yet, so nothing sends again. */
  readonly isSending: boolean;
  /** Why asking isn't possible right now, shown in place of what an ask changes; `null` when it is. */
  readonly unavailable: string | null;
  /** Asks with the box's text and the references added to it; a chip's ask carries its preset in `draft`. */
  readonly onAsk: (text: string, references: readonly Reference[]) => void;
}

/** Find inspiration: how to open it, absent when the user's coding agent can't search, and its button for focus. */
export interface AskFind {
  readonly onOpen: (() => void) | undefined;
  readonly buttonRef: RefObject<HTMLButtonElement | null>;
}
