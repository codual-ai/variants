import type { AppFacts, ScreenSummary } from "@codual/variants-runner";

type QueueState =
  | { kind: "idle" }
  | { kind: "drawing"; done: Promise<void> }
  | { kind: "closed"; done: Promise<void> };

/**
 * Draws screens one at a time in the background, in the order last lined up. A hold pauses it after the screen
 * being drawn, so an ask's previews wait for one background screen at most.
 */
export class PreviewQueue {
  #waiting: string[] = [];
  #holds = 0;
  #state: QueueState = { kind: "idle" };

  constructor(private readonly draw: (screenId: string) => Promise<void>) {}

  /** Replaces the screens still waiting with `screenIds`, drawn in this order. */
  lineUp(screenIds: readonly string[]) {
    if (this.#state.kind === "closed") return;
    this.#waiting = [...screenIds];
    this.#drawNext();
  }

  /** Pauses drawing until the returned release is called; drawing resumes once every hold is released. */
  hold(): () => void {
    this.#holds += 1;
    let isReleased = false;
    return () => {
      if (isReleased) return;
      isReleased = true;
      this.#holds -= 1;
      this.#drawNext();
    };
  }

  /** Stops drawing, waiting for the screen being drawn. */
  close(): Promise<void> {
    if (this.#state.kind === "closed") return this.#state.done;
    const done = this.#state.kind === "drawing" ? this.#state.done : Promise.resolve();
    this.#state = { kind: "closed", done };
    this.#waiting = [];
    return done;
  }

  #drawNext() {
    if (this.#state.kind !== "idle" || this.#holds > 0) return;
    const screenId = this.#waiting.shift();
    if (screenId === undefined) return;
    // A screen that fails here is drawn again when it opens, which says why.
    const done = this.draw(screenId).then(
      () => this.#drawn(),
      () => this.#drawn(),
    );
    this.#state = { kind: "drawing", done };
  }

  #drawn() {
    if (this.#state.kind === "closed") return;
    this.#state = { kind: "idle" };
    this.#drawNext();
  }
}

/**
 * The other screens to draw after `opened`: those it links to first, then the rest, best first. Only screens on
 * its own platform, so background drawing never swaps the simulators to another renderer.
 */
export function drawOrder(facts: AppFacts, opened: ScreenSummary): string[] {
  const others = facts
    .screens()
    .filter((screen) => screen.id !== opened.id && screen.framework === opened.framework)
    .map((screen) => screen.id);
  const linked = linksOf(facts, opened).filter((target) => others.includes(target));
  return [...new Set([...linked, ...others])];
}

function linksOf(facts: AppFacts, screen: ScreenSummary): string[] {
  try {
    return facts
      .screenFacts({ kind: "screen", screen: screen.id })
      .journey.actions.map(({ target }) => target);
  } catch {
    // A screen whose code Codual can't read yet links nowhere it knows of; its preview says why.
    return [];
  }
}
