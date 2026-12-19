interface Waiting {
  key: string;
  draw: () => Promise<void>;
  done: Promise<void>;
  settle: () => void;
  /** Lined up "last": what is added at the back later goes ahead of it. */
  staysLast: boolean;
}

/** Where `add` puts a preview: first, at the back, or last, behind what is added at the back later too. */
export type LinePlace = "front" | "back" | "last";

/**
 * The previews waiting to be drawn, one at a time, so each knows its place in line and when it started. While any
 * wait, `hold` pauses the other screens' background drawing.
 */
export class PreviewLine {
  #waiting: Waiting[] = [];
  #drawing: { key: string; startedAt: number; done: Promise<void> } | undefined;
  #release: (() => void) | undefined;
  #isClosed = false;

  constructor(
    private readonly hold: () => () => void,
    private readonly changed: () => void,
  ) {}

  /**
   * Lines up `draw` under `key`, in `place`; a key already in line or being drawn keeps its place.
   * Settles once it is drawn, or dropped by `close`.
   */
  add(key: string, draw: () => Promise<void>, place: LinePlace = "back"): Promise<void> {
    if (this.#drawing?.key === key) return this.#drawing.done;
    const waiting = this.#waiting.find((each) => each.key === key);
    if (waiting !== undefined) return waiting.done;
    if (this.#isClosed) return Promise.resolve();
    let settle = () => {};
    const done = new Promise<void>((resolve) => {
      settle = resolve;
    });
    const entry = { key, draw, done, settle, staysLast: place === "last" };
    const firstLast = this.#waiting.findIndex((each) => each.staysLast);
    if (place === "front") this.#waiting.unshift(entry);
    else if (place === "back" && firstLast !== -1) this.#waiting.splice(firstLast, 0, entry);
    else this.#waiting.push(entry);
    this.#release ??= this.hold();
    this.#drawNext();
    this.changed();
    return done;
  }

  /** Takes the preview under `key` out of line, settling it, if it is still waiting. */
  drop(key: string) {
    const index = this.#waiting.findIndex((each) => each.key === key);
    if (index === -1) return;
    const [dropped] = this.#waiting.splice(index, 1);
    dropped?.settle();
    this.changed();
  }

  /** Its place among the previews waiting, from 1; undefined when it isn't waiting. */
  position(key: string): number | undefined {
    const index = this.#waiting.findIndex((each) => each.key === key);
    return index === -1 ? undefined : index + 1;
  }

  /** When the preview under `key` started drawing, if it is being drawn now. */
  startedAt(key: string): number | undefined {
    return this.#drawing?.key === key ? this.#drawing.startedAt : undefined;
  }

  /** When the preview being drawn now started; undefined when none is. */
  get drawingSince(): number | undefined {
    return this.#drawing?.startedAt;
  }

  /** Settles once the preview being drawn now is done; undefined when none is. */
  get drawing(): Promise<void> | undefined {
    return this.#drawing?.done;
  }

  /** Drops what is waiting and settles once the preview being drawn is done. */
  close(): Promise<void> {
    this.#isClosed = true;
    for (const entry of this.#waiting.splice(0)) entry.settle();
    return this.#drawing?.done ?? Promise.resolve();
  }

  #drawNext() {
    if (this.#drawing !== undefined) return;
    const next = this.#waiting.shift();
    if (next === undefined) {
      this.#release?.();
      this.#release = undefined;
      return;
    }
    this.#drawing = { key: next.key, startedAt: Date.now(), done: next.done };
    void next
      .draw()
      .catch(() => undefined)
      .finally(() => {
        this.#drawing = undefined;
        next.settle();
        this.#drawNext();
        this.changed();
      });
  }
}
