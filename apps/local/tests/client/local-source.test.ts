import { afterEach, describe, expect, it, vi } from "vitest";
import type { Snapshot } from "../../src/api.js";
import { connectSource } from "../../src/client/local-source.js";

const SNAPSHOT: Snapshot = {
  project: { name: "Acme", branch: "main", agent: "Coding agent", canFind: false, screens: [] },
  screen: "paywall",
  tree: {
    current: "original",
    variants: [
      { id: "original", parent: null, branch: "main", platforms: ["ios"], status: { state: "built" } },
    ],
  },
  details: {},
  asks: [],
  emptyAsk: null,
  used: null,
  fixed: { concept: false, layout: false, look: true, text: true, journey: true },
  suggestions: [],
  error: null,
};

/** The source of a page whose stream just opened, every action it sends, and how to answer the next one. */
async function connected() {
  const streams: { onopen?: () => void }[] = [];
  vi.stubGlobal(
    "EventSource",
    class {
      onopen?: () => void;
      constructor() {
        streams.push(this);
      }
      set onmessage(receive: (message: { data: string }) => void) {
        queueMicrotask(() => receive({ data: JSON.stringify(SNAPSHOT) }));
      }
    },
  );
  const answers: (() => void)[] = [];
  const sent: unknown[] = [];
  vi.stubGlobal("fetch", (_url: string, { body }: { body: string }) => {
    sent.push(JSON.parse(body));
    return new Promise((resolve) => answers.push(() => resolve(new Response())));
  });
  const source = await connectSource();
  return { source, sent, answer: () => answers.shift()?.(), reconnect: () => streams[0]?.onopen?.() };
}

const FIRST = { screen: "paywall", variant: "first" };
const SECOND = { screen: "paywall", variant: "second" };

describe("the page's source", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("says what's on the phone one at a time, so the last one said is the last to arrive", async () => {
    const { source, sent, answer } = await connected();
    source.pick(FIRST.screen, FIRST.variant);
    source.pick(SECOND.screen, SECOND.variant);
    await vi.waitFor(() => expect(sent).toEqual([FIRST]));
    answer();
    await vi.waitFor(() => expect(sent).toEqual([FIRST, SECOND]));
  });

  it("says it again once reconnected, only in the window in use", async () => {
    let isInUse = true;
    vi.stubGlobal("document", { hasFocus: () => isInUse });
    const { source, sent, answer, reconnect } = await connected();
    reconnect();
    source.pick(FIRST.screen, FIRST.variant);
    await vi.waitFor(() => expect(sent).toEqual([FIRST]));
    answer();
    reconnect();
    await vi.waitFor(() => expect(sent).toEqual([FIRST, FIRST]));
    answer();
    isInUse = false;
    reconnect();
    await new Promise((resolve) => setTimeout(resolve));
    expect(sent).toHaveLength(2);
  });
});
