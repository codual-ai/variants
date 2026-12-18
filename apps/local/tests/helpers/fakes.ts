import path from "node:path";
import type { Variant } from "@codual/variants-core";
import type { Renderer, RenderJobInput, RenderResult, ScreenElement } from "@codual/variants-render";
import type { AppFacts, RunEvent, RunOptions, RunRequest, VariantNumber } from "@codual/variants-runner";
import { vi } from "vitest";
import { gitIn, tempDir, writeFiles } from "../../../../packages/runner/tests/helpers/repo.js";
import type { AskRun, StartRun } from "../../src/server/ask-run.js";

export const SCREEN_ID = "react-native:src/PaywallScreen.tsx#PaywallScreen";
export const SCREEN_FILE = "src/PaywallScreen.tsx";
export const SCREEN_TEXT = "export default function PaywallScreen() { return null; }\n";

const span = { file: SCREEN_FILE, line: 1, start: 0, end: 10 };

/** A one-screen app: a paywall with a headline, a plan list and a price. */
export function fakeFacts(): AppFacts {
  const facts: AppFacts = {
    screens: () => [{ id: SCREEN_ID, name: "PaywallScreen", file: SCREEN_FILE, framework: "react-native" }],
    withChanges: async () => facts,
    screenFacts: () => ({
      tokens: { framework: "react-native", colors: [], typeStyles: [], fonts: [], spacing: [], radii: [] },
      layout: {
        id: "",
        kind: "view-ref",
        span,
        children: [{ id: "lazy-list", kind: "lazy-list", span, children: [] }],
      },
      strings: [
        { text: "Build better habits", span },
        { text: "$39.99 a year", span },
      ],
      journey: { screens: [SCREEN_ID], actions: [] },
    }),
    filesFor: () => [{ file: SCREEN_FILE, why: "declaration" }],
    tokens: () => ({ colors: {}, type: {} }),
    parts: () => [
      { id: "stack-v/text", label: "Build better habits", span },
      { id: "stack-v/lazy-list", label: "List", span },
    ],
    unreadableLayout: () => undefined,
    skipped: { truncated: false, unreadable: [] },
  };
  return facts;
}

/** A renderer that draws every screen as the same few bytes with `elements` on it, and records the jobs it gets. */
export function fakeRenderer(elements: readonly ScreenElement[] = []) {
  const jobs: RenderJobInput[] = [];
  const renderer: Renderer = {
    platform: "react-native",
    start: vi.fn(async () => undefined),
    async *render(job: RenderJobInput): AsyncGenerator<RenderResult> {
      jobs.push(job);
      for (const variant of job.variants) {
        yield { variantId: variant.id, png: new Uint8Array([137, 80, 78, 71]), durationMs: 1234, elements };
      }
    },
    stop: vi.fn(async () => undefined),
  };
  return { renderer, jobs };
}

/** A run the test drives: it accepts or fails variants and finishes when told, as an agent would. */
export interface FakeRun extends AskRun {
  request: RunRequest;
  options: RunOptions;
  reply: string | undefined;
  accept(number: VariantNumber, files: Readonly<Record<string, string>>): Promise<void>;
  /** Turns a draft down, as the checks do; with no retries left it is rejected for good. */
  reject(number: VariantNumber, reasons: readonly string[], retriesLeft: number): void;
  fail(number: VariantNumber, reason: string): void;
  /** Adds variant `number`, drafting, in place of one rejected for good. */
  replace(number: VariantNumber, replaces: VariantNumber): void;
  finish(): void;
  closed: boolean;
}

/** Starts fake runs in `repo`, each giving its variants real branches from the base commit; ids start with `prefix`. */
export function fakeRuns(repo: string, prefix = "run") {
  const runs: FakeRun[] = [];
  const startRun: StartRun = async (request, options) => {
    const id = `${prefix}${runs.length + 1}`;
    let variants: Variant[] = [];
    const add = (number: number) => {
      const branch = `variants/${id}/${number}`;
      gitIn(repo, "branch", branch, request.baseCommit);
      const status = { state: "drafting" } as const;
      variants.push({
        id: `${id}/${number}`,
        parent: options.parent,
        branch,
        platforms: [request.platform],
        status,
      });
    };
    for (let number = 1; number <= request.count; number++) add(number);
    const listeners = new Set<(event: RunEvent) => void>();
    let finish = () => {};
    const done = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const settle = (number: VariantNumber, change: Partial<Variant>, event: RunEvent) => {
      variants = variants.map((variant) =>
        variant.id === `${id}/${number}` ? { ...variant, ...change } : variant,
      );
      for (const listener of listeners) listener(event);
    };
    const run: FakeRun = {
      id,
      request,
      options,
      selection: request.selection,
      closed: false,
      reply: undefined,
      get variants() {
        return variants;
      },
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      done,
      close: async () => {
        run.closed = true;
      },
      accept: async (number, files) => {
        await commitTo(repo, `variants/${id}/${number}`, files);
        settle(
          number,
          {
            label: `Direction ${number}`,
            summary: `Bets on direction ${number}.`,
            status: { state: "accepted" },
          },
          { type: "accepted", variant: number },
        );
      },
      reject: (number, reasons, retriesLeft) =>
        settle(
          number,
          retriesLeft === 0 ? { status: { state: "rejected", reason: reasons.join(" ") } } : {},
          { type: "rejected", variant: number, reasons, retriesLeft },
        ),
      fail: (number, reason) =>
        settle(number, { status: { state: "failed", reason } }, { type: "failed", variant: number, reason }),
      replace: (number, replaces) => {
        add(number);
        for (const listener of listeners) listener({ type: "replacing", variant: number, replaces });
      },
      finish: () => finish(),
    };
    runs.push(run);
    return run;
  };
  return { runs, startRun };
}

async function commitTo(repo: string, branch: string, files: Readonly<Record<string, string>>) {
  const worktree = path.join(await tempDir(), "variant");
  gitIn(repo, "worktree", "add", "--quiet", worktree, branch);
  await writeFiles(worktree, files);
  gitIn(worktree, "add", "--all");
  gitIn(worktree, "commit", "--quiet", "-m", "Variant");
  gitIn(repo, "worktree", "remove", worktree);
}

/** What an ask holds fixed in these tests: the text and the journey. */
export const KEEP_TEXT = { concept: false, layout: false, look: false, text: true, journey: true };

/** An Explore ask about the whole screen, from the original, for `count` variants. */
export const explore = (count: number) => ({
  text: "Make the yearly plan stand out",
  quickAsk: null,
  from: "original",
  selection: { kind: "screen", screen: SCREEN_ID },
  keep: KEEP_TEXT,
  mode: "explore",
  count,
});
