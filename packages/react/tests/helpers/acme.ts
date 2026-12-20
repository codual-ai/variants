import type { Tree, Variant, VariantStatus } from "@codual/variants-core/browser";
import { vi } from "vitest";
import type {
  Ask,
  PreviewScreen,
  Region,
  Suggestion,
  VariantDetails,
  VariantsSnapshot,
  VariantsSource,
  WordedAskRequest,
} from "../../src/types.js";

const PLATFORMS = ["ios", "android", "react-native"] as const;

export function variant(
  id: string,
  parent: string | null,
  status: VariantStatus = { state: "built" },
): Variant {
  return { id, parent, branch: `variants/${id}`, platforms: [...PLATFORMS], status };
}

/** The variant's paywall screen, with its picture, or with none while it isn't drawn yet. */
function screen(name: string, { isDrawn }: { readonly isDrawn: boolean }): PreviewScreen {
  return {
    id: "paywall",
    image: isDrawn ? { src: `/${name}.jpg`, seconds: 3.6 } : null,
    regions: [{ id: "plans", label: "Plans", rect: { x: 0, y: 0.6, width: 1, height: 0.2 }, inCode: true }],
  };
}

function details(name: string, summary: string, { isAndroidDrawn = true } = {}): VariantDetails {
  return {
    name,
    summary,
    isFixing: false,
    screens: {
      ios: [screen(name, { isDrawn: true })],
      android: [screen(name, { isDrawn: isAndroidDrawn })],
      "react-native": [screen(name, { isDrawn: true })],
    },
    seconds: isAndroidDrawn ? 12 : null,
  };
}

const KEEP_LOOKS = { concept: false, layout: true, look: false, text: true, journey: true };

const SUGGESTIONS: readonly Suggestion[] = [
  {
    text: "Try different layouts",
    fixed: { concept: false, layout: false, look: true, text: true, journey: true },
    mode: "screen",
  },
  { text: "Try new colors & type", fixed: KEEP_LOOKS, mode: "screen" },
  {
    text: "Make the yearly plan stand out",
    fixed: { concept: false, layout: false, look: false, text: true, journey: true },
    mode: "screen",
  },
];

/** The paywall one round in, saved before replacements: two new looks, one still rendering on Android, one failed. */
export function acmeSnapshot(): VariantsSnapshot {
  const tree: Tree = {
    current: "original",
    variants: [
      variant("original", null),
      variant("dark", "original"),
      variant("minimal", "original"),
      variant("sage", "original", {
        state: "failed",
        reason: "The agent couldn’t get this one working after 2 tries.",
      }),
    ],
  };
  const ask: Ask = {
    id: "r1",
    text: "More like this",
    mode: "explore",
    quickAsk: "new-designs",
    from: "original",
    keep: KEEP_LOOKS,
    variants: ["dark", "minimal", "sage"],
    seconds: 41,
    selection: { kind: "screen", screen: "paywall" },
  };
  return {
    project: {
      name: "Acme Habits",
      branch: "main",
      agent: "Coding agent",
      github: null,
      asksBeforePullRequest: true,
      screens: [
        { kind: "screen", id: "home", name: "Home", variants: 0 },
        { kind: "screen", id: "paywall", name: "Paywall", variants: 3 },
        { kind: "flow", id: "onboarding", name: "Onboarding", screens: 3 },
      ],
    },
    screen: "paywall",
    tree,
    details: {
      original: details("Current", "main"),
      dark: details("Dark premium", "near-black with gold accents"),
      minimal: details("Warm minimal", "soft cream, muted brown type", { isAndroidDrawn: false }),
      sage: details("Fresh sage", "pale green, calm and light", { isAndroidDrawn: false }),
    },
    asks: [ask],
    queue: { asks: [], isHeld: false },
    emptyAsk: null,
    saved: {},
    undoableSave: null,
    pullRequests: {},
    starred: [],
    archived: [],
    notArchivable: {},
    fixed: KEEP_LOOKS,
    suggestions: SUGGESTIONS,
    error: null,
  };
}

/** A source over a fixed snapshot whose actions are spies; `publish` swaps in a new snapshot. */
export function fakeSource(first: VariantsSnapshot = acmeSnapshot()) {
  let current = first;
  const listeners = new Set<() => void>();
  const source = {
    subscribe: (onChange: () => void) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    snapshot: () => current,
    open: vi.fn<VariantsSource["open"]>(),
    ask: vi.fn<VariantsSource["ask"]>(),
    pick: vi.fn<VariantsSource["pick"]>((_screen, id) =>
      publish({ ...current, tree: { ...current.tree, current: id } }),
    ),
    use: vi.fn<VariantsSource["use"]>(),
    createPullRequest: vi.fn<NonNullable<VariantsSource["createPullRequest"]>>(),
    planPullRequest: vi.fn<NonNullable<VariantsSource["planPullRequest"]>>(),
    undoUse: vi.fn<NonNullable<VariantsSource["undoUse"]>>(),
    retryPreview: vi.fn<NonNullable<VariantsSource["retryPreview"]>>(),
    rebuildApp: vi.fn<NonNullable<VariantsSource["rebuildApp"]>>(),
    fixDesign: vi.fn<NonNullable<VariantsSource["fixDesign"]>>(),
    stop: vi.fn<NonNullable<VariantsSource["stop"]>>(),
    startQueue: vi.fn<VariantsSource["startQueue"]>(),
    unqueue: vi.fn<VariantsSource["unqueue"]>(),
    dismissEmptyAsk: vi.fn<VariantsSource["dismissEmptyAsk"]>(() => publish({ ...current, emptyAsk: null })),
    rename: vi.fn<NonNullable<VariantsSource["rename"]>>(async (_screen, id, name) => {
      const details = { ...current.details[id]!, name: name || "Agent name" };
      publish({ ...current, details: { ...current.details, [id]: details } });
      return { ok: true };
    }),
    star: vi.fn<NonNullable<VariantsSource["star"]>>(async (_screen, id, isStarred) => {
      const others = current.starred.filter((each) => each !== id);
      publish({ ...current, starred: isStarred ? [...others, id] : others });
      return { ok: true };
    }),
    archive: vi.fn<NonNullable<VariantsSource["archive"]>>(async (_screen, rounds, isArchived) => {
      const others = current.archived.filter((each) => !rounds.includes(each));
      publish({ ...current, archived: isArchived ? [...others, ...rounds] : others });
      return { ok: true };
    }),
    diffUrl: vi.fn<NonNullable<VariantsSource["diffUrl"]>>((id) => `/diff/${id}`),
    fix: vi.fn<VariantsSource["fix"]>((aspect, isFixed) =>
      publish({ ...current, fixed: { ...current.fixed, [aspect]: isFixed } }),
    ),
  } satisfies VariantsSource;
  function publish(next: VariantsSnapshot) {
    current = next;
    for (const listener of listeners) listener();
  }
  return { source, publish };
}

/** The first ask sent to a fake source, which must be a worded one. */
export function firstAsk({ ask }: ReturnType<typeof fakeSource>["source"]): WordedAskRequest {
  const request = ask.mock.calls[0]?.[0];
  if (request === undefined || request.mode === "redo") throw new Error("No worded ask was sent.");
  return request;
}

/** The acme workspace with one more region on the original's preview. */
export function withRegion(region: Region): VariantsSnapshot {
  const snapshot = acmeSnapshot();
  const original = snapshot.details.original!;
  const ios = original.screens.ios![0]!;
  const screens = { ios: [{ ...ios, regions: [...ios.regions, region] }] };
  return { ...snapshot, details: { ...snapshot.details, original: { ...original, screens } } };
}
