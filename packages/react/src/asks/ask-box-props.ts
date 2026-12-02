import type { Reference } from "@codual/variants-core/browser";
import type { RefObject } from "react";
import type { AskMode } from "../types.js";
import type { StopControl } from "./running-strip.js";
import type { Renaming } from "./variant-name.js";

/** Explore or Refine, and how many variants an Explore ask makes. */
export interface AskModeControl {
  readonly askMode: AskMode;
  /** Whether the ask grows from a variant, which can be refined; your current screen only explores. */
  readonly canRefine: boolean;
  readonly onAskModeChange: (askMode: AskMode) => void;
  readonly count: number;
  readonly onCountChange: (count: number) => void;
}

/** What the next ask grows from, and the box's hint. */
export interface AskFrom {
  /** A variant's name, or "your current screen". */
  readonly name: string;
  /** The variant, to rename; `null` for your current screen, or while its name can't be changed. */
  readonly renaming: Renaming | null;
  readonly placeholder: string;
  /** Said at the end of its line, such as "starts a new branch"; `null` for nothing. */
  readonly note: string | null;
}

/** Whether an ask can be sent now, and what sends it. */
export interface AskSending {
  /** The ask running on this screen, which the send button stops whatever is typed. */
  readonly running: StopControl | null;
  /** An ask was just sent and hasn't shown yet, so nothing sends again. */
  readonly isSending: boolean;
  /** Why asking isn't possible right now, shown above the chips; `null` when it is. */
  readonly unavailable: string | null;
  /** Asks with the box's text and the references added to it; a starter ask's locks are in the draft. */
  readonly onAsk: (text: string, references: readonly Reference[]) => void;
}

/** Find inspiration: how to open it, absent when the user's coding agent can't search, and its button for focus. */
export interface AskFind {
  readonly onOpen: (() => void) | undefined;
  readonly buttonRef: RefObject<HTMLButtonElement | null>;
}
