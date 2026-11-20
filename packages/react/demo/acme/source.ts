import { addChild, createTree, pick, type Tree, type VariantStatus } from "@variance/core/browser";
import type { Ask, AskRequest, VarianceSnapshot, VarianceSource, VariantDetails } from "../../src/index.js";
import { type Design, describe, LAYOUTS, LOOKS, ORIGINAL, PAYWALL, PLATFORMS, SCREENS } from "./catalog.js";
import { EXPLORED_DESIGNS, explored } from "./explored.js";

const CHECK_MS = 700;
const RENDER_MS = 900;
const SLOW_MS = 6000;

interface ScreenState {
  readonly tree: Tree;
  readonly details: Readonly<Record<string, VariantDetails>>;
  readonly asks: readonly Ask[];
}

/**
 * A stand-in for the runner and renderer. Asks for new layouts or new looks grow the paywall's variants on
 * timers; anything else comes back set aside, since the demo only has pictures for those.
 */
export function createAcmeSource(start: "first-run" | "explored"): VarianceSource {
  const screens = new Map<string, ScreenState>();
  const listeners = new Set<() => void>();
  let snapshot: VarianceSnapshot = withCount({
    project: { name: "Acme Habits", branch: "main", agent: "Coding agent", screens: SCREENS },
    screen: PAYWALL,
    ...(start === "explored" ? explored() : blank(PAYWALL)),
    used: null,
  });
  let round = snapshot.asks.length;
  const designs = new Map<string, Design>([
    [ORIGINAL.id, ORIGINAL],
    ...(start === "explored" ? EXPLORED_DESIGNS : []),
  ]);

  const update = (change: Partial<VarianceSnapshot>) => {
    snapshot = withCount({ ...snapshot, ...change });
    for (const listener of listeners) listener();
  };
  // Timers finish work for the screen they started on, even after another screen is opened.
  const stateOf = (screenId: string): ScreenState =>
    screenId === snapshot.screen ? snapshot : (screens.get(screenId) ?? blank(screenId));
  const updateScreen = (screenId: string, change: (state: ScreenState) => Partial<ScreenState>) => {
    const next = { ...stateOf(screenId), ...change(stateOf(screenId)) };
    if (screenId === snapshot.screen) update(next);
    else screens.set(screenId, { tree: next.tree, details: next.details, asks: next.asks });
  };
  const setVariant = (screenId: string, id: string, status: VariantStatus | null, details: VariantDetails) =>
    updateScreen(screenId, (state) => ({
      tree: status === null ? state.tree : withStatus(state.tree, id, status),
      details: { ...state.details, [id]: details },
    }));
  const settle = (screenId: string, askId: string, seconds: number) =>
    updateScreen(screenId, (state) => ({
      asks: state.asks.map((ask) => (ask.id === askId ? { ...ask, seconds } : ask)),
    }));

  const grow = (screenId: string, askId: string, from: string, design: Design, index: number) => {
    const id = `${design.id}-${askId}`;
    designs.set(id, design);
    update({
      tree: addChild(snapshot.tree, from, {
        id,
        branch: `variance/paywall-${design.id}`,
        platforms: [...PLATFORMS],
        status: { state: "drafting" },
      }),
      details: { ...snapshot.details, [id]: describe(design, "none", false) },
    });
    const checked = CHECK_MS + index * 300;
    setTimeout(
      () => setVariant(screenId, id, { state: "accepted" }, describe(design, "sketch", false)),
      checked,
    );
    setTimeout(
      () => setVariant(screenId, id, { state: "built" }, describe(design, "real", false)),
      checked + RENDER_MS,
    );
    if (design.slowPlatform !== undefined) {
      setTimeout(() => setVariant(screenId, id, null, describe(design, "real", true)), checked + SLOW_MS);
    }
    return id;
  };

  return {
    subscribe: (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    snapshot: () => snapshot,
    open: (screenId) => {
      screens.set(snapshot.screen, { tree: snapshot.tree, details: snapshot.details, asks: snapshot.asks });
      update({ screen: screenId, ...(screens.get(screenId) ?? blank(screenId)) });
    },
    ask: (request) => {
      const from = designs.get(request.from) ?? ORIGINAL;
      const proposals =
        request.mode === "refine"
          ? [refined(from, request.text)]
          : propose(request, from).slice(0, request.count);
      const askId = `r${++round}`;
      update({
        asks: [
          ...snapshot.asks,
          {
            id: askId,
            text: request.text,
            mode: request.mode,
            refinement: request.refinement,
            from: request.from,
            selection: request.selection,
            keep: request.keep,
            variants: [],
            seconds: null,
          },
        ],
      });
      const screenId = snapshot.screen;
      const ids = proposals.map((design, index) => grow(screenId, askId, request.from, design, index));
      update({ asks: snapshot.asks.map((ask) => (ask.id === askId ? { ...ask, variants: ids } : ask)) });
      setTimeout(
        () => settle(screenId, askId, Math.round((CHECK_MS + RENDER_MS + 600) / 100) / 10),
        CHECK_MS + RENDER_MS + 600,
      );
    },
    pick: (variantId) => update({ tree: pick(snapshot.tree, variantId) }),
    use: (variantId) => {
      const screenId = snapshot.screen;
      const branch = snapshot.tree.variants.find((variant) => variant.id === variantId)?.branch ?? "";
      setTimeout(() => {
        updateScreen(screenId, (state) => ({ tree: pick(state.tree, variantId) }));
        update({ used: { variant: variantId, diffUrl: `#diff/${branch}` } });
      }, CHECK_MS);
    },
  };
}

/** A Refine ask's one change, shown with another of the demo's pictures. */
function refined(from: Design, text: string): Design {
  const picture = [...LOOKS, ...LAYOUTS].find((design) => design.id !== from.id) ?? ORIGINAL;
  return { ...picture, name: text };
}

/**
 * New looks for a design with the image on top, new layouts otherwise. The demo only has pictures for those, so
 * any other ask gets the nearest of them.
 */
function propose(request: AskRequest, from: Design): readonly Design[] {
  const others = (designs: readonly Design[]) => designs.filter((design) => design.id !== from.id);
  if (request.keep.layout && !request.keep.look && from.isHero) return others(LOOKS);
  return others(LAYOUTS);
}

/** The open screen's entry in the screen list, with its current number of variants. */
function withCount(snapshot: VarianceSnapshot): VarianceSnapshot {
  const count = snapshot.tree.variants.length - 1;
  const screens = snapshot.project.screens.map((screen) =>
    screen.id === snapshot.screen && screen.kind === "screen" ? { ...screen, variants: count } : screen,
  );
  return { ...snapshot, project: { ...snapshot.project, screens } };
}

function withStatus(tree: Tree, id: string, status: VariantStatus): Tree {
  return {
    ...tree,
    variants: tree.variants.map((variant) => (variant.id === id ? { ...variant, status } : variant)),
  };
}

function blank(screenId: string): ScreenState {
  const hasPictures = screenId === PAYWALL;
  return {
    tree: createTree({
      id: ORIGINAL.id,
      branch: "main",
      platforms: [...PLATFORMS],
      status: { state: "built" },
    }),
    details: { [ORIGINAL.id]: describe(ORIGINAL, hasPictures ? "real" : "none", true) },
    asks: [],
  };
}
