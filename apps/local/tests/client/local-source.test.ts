import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REFUSED, type Snapshot } from "../../src/api.js";
import { connectSource } from "../../src/client/local-source.js";

const SNAPSHOT: Snapshot = {
  project: {
    name: "Acme",
    branch: "main",
    agent: "Coding agent",
    canFind: false,
    screens: [],
    github: null,
    asksBeforePullRequest: true,
  },
  screen: "paywall",
  tree: {
    current: "original",
    variants: [
      { id: "original", parent: null, branch: "main", platforms: ["ios"], status: { state: "built" } },
    ],
  },
  details: {},
  asks: [],
  queue: { asks: [], isHeld: false },
  emptyAsk: null,
  saved: {},
  undoableSave: null,
  pullRequests: {},
  starred: [],
  archived: [],
  notArchivable: {},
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
  const answers: ((response: Response) => void)[] = [];
  const sent: unknown[] = [];
  vi.stubGlobal("fetch", (_url: string, { body }: { body: string }) => {
    sent.push(JSON.parse(body));
    return new Promise((resolve) => answers.push(resolve));
  });
  const source = await connectSource();
  return {
    source,
    sent,
    answer: (response = new Response()) => answers.shift()?.(response),
    reconnect: () => streams[0]?.onopen?.(),
  };
}

/** Whether this page's window is the one in use. */
let isInUse = true;

const FIRST = { screen: "paywall", variant: "first" };
const SECOND = { screen: "paywall", variant: "second" };
const THIRD = { screen: "paywall", variant: "third" };
const REFUSAL = "Codual couldn't save what's on the phone.";

describe("the page's source", () => {
  beforeEach(() => {
    isInUse = true;
    vi.stubGlobal("document", { hasFocus: () => isInUse });
  });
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

  it("says only the newest of the picks made while one was on its way", async () => {
    const { source, sent, answer } = await connected();
    source.pick(FIRST.screen, FIRST.variant);
    source.pick(SECOND.screen, SECOND.variant);
    source.pick(THIRD.screen, THIRD.variant);
    await vi.waitFor(() => expect(sent).toEqual([FIRST]));
    answer();
    await vi.waitFor(() => expect(sent).toEqual([FIRST, THIRD]));
  });

  it("drops a pick waiting its turn once the window is no longer in use", async () => {
    const { source, sent, answer } = await connected();
    source.pick(FIRST.screen, FIRST.variant);
    source.pick(SECOND.screen, SECOND.variant);
    await vi.waitFor(() => expect(sent).toEqual([FIRST]));
    isInUse = false;
    answer();
    await new Promise((resolve) => setTimeout(resolve));
    expect(sent).toEqual([FIRST]);
  });

  it("says why a pick was refused", async () => {
    const { source, answer } = await connected();
    source.pick(FIRST.screen, FIRST.variant);
    answer(new Response(REFUSAL, { status: REFUSED }));
    await vi.waitFor(() => expect(source.snapshot().error).toBe(REFUSAL));
  });
});
