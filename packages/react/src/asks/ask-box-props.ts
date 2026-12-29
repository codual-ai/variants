import type { Reference } from "@codual/variants-core/browser";
import type { RefObject } from "react";
import type { ScreenChoice } from "../top-bar/screen-picker.js";
import type { AskMode } from "../types.js";

/** Explore or Refine, and how many variants an Explore ask makes. */
export interface AskModeControl {
  readonly askMode: AskMode;
  readonly onAskModeChange: (askMode: AskMode) => void;
  readonly count: number;
  /** Changes the count; absent where the host picks it, so the ask line doesn't offer it. */
  readonly onCountChange: ((count: number) => void) | undefined;
}

/** What the next ask grows from, and the box's hint. */
export interface AskFrom {
  /** A variant's name, or the screen's, as the screen list shows it, when asks grow from your current screen. */
  readonly name: string;
  readonly isCurrentScreen: boolean;
  readonly placeholder: string;
  /** The screen to ask about, first in the line, for a host without the top bar's picker; `null` for none. */
  readonly screen: ScreenChoice | null;
}

/** Whether an ask can be sent now, and what sends it. */
export interface AskSending {
  /** Whether an ask runs or waits on this screen, so one sent now joins the queue. */
  readonly isQueuing: boolean;
  /**
   * What Codual is still taking, so nothing sends until it has, and what's typed stays in the box: an ask sent from
   * the box, as its send button shows, another click, or nothing.
   */
  readonly waiting: "its ask" | "another click" | "nothing";
  /** Why asking isn't possible now, shown above the chips; `null` for no reason to show, even while `waiting`. */
  readonly unavailable: string | null;
  /** Asks with the box's text and the references added to it; a starter ask's locks are in the draft. */
  readonly onAsk: (text: string, references: readonly Reference[]) => void;
}

/** Find inspiration: how to open it, absent when the user's coding agent can't search, and its button for focus. */
export interface AskFind {
  readonly onOpen: (() => void) | undefined;
  readonly buttonRef: RefObject<HTMLButtonElement | null>;
}
