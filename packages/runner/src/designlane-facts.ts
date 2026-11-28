import type { Selection } from "@codual/variants-core";
import type {
  CodeSpan,
  FileTokens,
  JourneyFacts,
  LayoutNode,
  ScreenFacts,
  StringUse,
} from "@codual/variants-fingerprint";
import {
  type AppView,
  type StringUse as DesignlaneString,
  type FrameworkScan,
  readApp,
} from "designlane/read";
import { fileTokensFromDesignlane } from "./designlane-tokens.js";
import { type AppFacts, type AppTokens, type FactsProvider, type Palette, screenCode } from "./facts.js";

/** Reads the app with Designlane's `designlane/read`. */
export const designlaneFacts: FactsProvider = {
  readApp: async (root) => factsOf(await readApp(root)),
};

function factsOf(app: AppView): AppFacts {
  const facts: AppFacts = {
    screens: () =>
      app
        .screens()
        .filter((screen) => screen.kind === "screen")
        .map(({ id, name, file, framework }) => ({ id, name, file, framework })),
    withChanges: async (changes) => factsOf(await app.withChanges(Object.fromEntries(changes))),
    screenFacts: (selection) => screenFactsOf(app, facts, selection),
    filesFor: (selection) => app.filesFor(screenOf(selection)),
    tokens: (selection) => namedTokens(app, screenOf(selection)),
    palette: (selection) => paletteOf(app, screenOf(selection)),
    fileTokens: (file) => {
      const tokens = app.tokensIn(file);
      return tokens === undefined ? undefined : fileTokensFromDesignlane(tokens);
    },
    parts: (screen) => (app.screenParts(screen) ?? []).map(({ id, label, span }) => ({ id, label, span })),
    unreadableLayout: (screen) => app.layoutIssues(screen).unreadable?.span,
    skipped: app.skipped,
  };
  return facts;
}

function screenOf(selection: Selection): string {
  if (selection.kind === "flow") throw new Error("Codual reads one screen at a time; flows aren't read yet.");
  return selection.screen;
}

function screenFactsOf(app: AppView, facts: AppFacts, selection: Selection): ScreenFacts {
  const screen = screenOf(selection);
  const files = screenCode(facts, selection);
  const layout = layoutOf(app, selection, new Set(files));
  return {
    tokens: tokensOf(app, files),
    ...(layout === undefined ? unread(facts.unreadableLayout(screen) ?? fileStart(files)) : { layout }),
    strings: files.flatMap((file) => (app.stringsIn(file) ?? []).map(stringOf)),
    journey: journeyOf(app, screen),
  };
}

function tokensOf(app: AppView, files: readonly string[]): FileTokens {
  const each = files.flatMap((file) => {
    const tokens = app.tokensIn(file);
    return tokens === undefined ? [] : [fileTokensFromDesignlane(tokens)];
  });
  const [first] = each;
  if (first === undefined) throw new Error("Codual can't read this screen's code yet.");
  return {
    framework: first.framework,
    colors: each.flatMap((tokens) => tokens.colors),
    typeStyles: each.flatMap((tokens) => tokens.typeStyles),
    fonts: each.flatMap((tokens) => tokens.fonts),
    spacing: each.flatMap((tokens) => tokens.spacing),
    radii: each.flatMap((tokens) => tokens.radii),
  };
}

type TypeStyle = FrameworkScan["tokens"]["typeStyles"][number];
type ScaleStep = NonNullable<FrameworkScan["tokens"]["scales"]>["spacing"][number];

// Enough colors and components for any real app, without flooding the agent's context.
const MAX_COLORS = 40;
const MAX_COMPONENTS = 30;
// A font written in place ("System 12", "Inter 17 bold") isn't one of the app's styles.
const NAMED_TYPE: ReadonlySet<TypeStyle["kind"]> = new Set(["app", "text-style"]);

const frameworkOf = (app: AppView, screen: string) => {
  const framework = app.screen(screen)?.framework;
  return app.frameworks.find((each) => each.framework === framework);
};

function namedTokens(app: AppView, screen: string): AppTokens {
  const scan = frameworkOf(app, screen);
  const tokens = scan?.tokens;
  const colors = (tokens?.colors ?? []).flatMap(({ reference, light, dark }) =>
    reference === undefined ? [] : [[reference, dark === undefined ? light : `${light}, dark ${dark}`]],
  );
  const type = (tokens?.typeStyles ?? []).flatMap((style) =>
    NAMED_TYPE.has(style.kind) ? [[typeKey(style), typeValue(style)]] : [],
  );
  const components = [
    ...new Set(
      app
        .screens(scan?.framework)
        .filter((each) => each.kind === "component")
        .map((each) => each.name),
    ),
  ].slice(0, MAX_COMPONENTS);
  return {
    colors: Object.fromEntries(colors.slice(0, MAX_COLORS)),
    type: Object.fromEntries(type),
    ...scale("spacing", tokens?.scales?.spacing),
    ...scale("radii", tokens?.scales?.radii),
    ...(components.length === 0 ? {} : { components }),
  };
}

const scale = (kind: "spacing" | "radii", steps: readonly ScaleStep[] = []) =>
  steps.length === 0 ? {} : { [kind]: Object.fromEntries(steps.map((step) => [step.reference, step.value])) };

function paletteOf(app: AppView, screen: string): Palette {
  const scan = frameworkOf(app, screen);
  const tokens = scan?.tokens;
  const colors = [...(tokens?.colors ?? []), ...(tokens?.themes ?? []).flatMap((theme) => theme.colors)];
  // Designlane merges colors that look alike, so each use's own value counts too.
  const uses = [...new Set(app.screens(scan?.framework).map((each) => each.file))].flatMap((file) => {
    const used = app.tokensIn(file);
    return used === undefined ? [] : [used];
  });
  const named = (steps: readonly ScaleStep[] = [], used: readonly number[] = []) =>
    steps.length === 0 ? [] : [...steps.map((step) => step.value), ...used];
  return {
    colors: [
      ...colors.flatMap(({ light, dark }) => [light, ...(dark === undefined ? [] : [dark])]),
      ...uses.flatMap((used) => used.colors.flatMap((use) => use.value ?? [])),
    ],
    typeSizes: (tokens?.typeStyles ?? []).flatMap(({ size }) => (size === undefined ? [] : [size])),
    spacing: named(tokens?.scales?.spacing, tokens?.spacing),
    radii: named(tokens?.scales?.radii, tokens?.radii),
  };
}

// A style changed where it's used (`.brand.bold()`, named "brand bold") shares its declaration's reference.
const typeKey = ({ name, reference }: TypeStyle) =>
  reference === undefined || reference === name || reference.endsWith(`.${name}`)
    ? (reference ?? name)
    : `${reference} (${name})`;

// What a style inherits is the platform's default here, not part of the style.
const typeValue = ({ family, size, weight, inherits = [] }: TypeStyle) =>
  [
    inherits.includes("family") || family === "System" ? "" : family,
    size ?? "",
    inherits.includes("weight") ? "" : weight,
  ]
    .filter((part) => part !== "")
    .join(" ");

/**
 * The layout a selection is checked against. A part's is the view its parts are ids in (the screen, or the one view
 * it places), whose spans are all in one file. A whole screen's is its own, with the views it places from its own
 * code drawn in where they're placed, so a change inside them, or around them, both count.
 */
function layoutOf(
  app: AppView,
  selection: Selection,
  screenFiles: ReadonlySet<string>,
): LayoutNode | undefined {
  const screen = screenOf(selection);
  const parts = app.screenParts(screen) ?? [];
  // A part's id is in the layout of its view, so each view's layout is labeled before it is placed in the screen's.
  const labelsByView = new Map<string, Map<string, string>>();
  for (const part of parts) {
    const labels = labelsByView.get(part.view) ?? new Map<string, string>();
    labels.set(part.id, part.label);
    labelsByView.set(part.view, labels);
  }
  const labeledLayout = (view: string) => {
    const layout = app.layoutOf(view);
    return layout === undefined ? undefined : labelled(layout, labelsByView.get(view) ?? new Map());
  };
  const view = selection.kind === "part" ? (parts[0]?.view ?? screen) : screen;
  const layout = labeledLayout(view);
  if (layout === undefined) return undefined;
  return selection.kind === "part"
    ? layout
    : withPlacedViews(labeledLayout, app, layout, screenFiles, new Set([screen]));
}

function withPlacedViews(
  layoutOf: (view: string) => LayoutNode | undefined,
  app: AppView,
  node: LayoutNode,
  screenFiles: ReadonlySet<string>,
  drawn: ReadonlySet<string>,
): LayoutNode {
  const ref = node.kind === "view-ref" ? node.ref : undefined;
  const file = ref === undefined ? undefined : app.screen(ref)?.file;
  const placed =
    ref !== undefined && file !== undefined && screenFiles.has(file) && !drawn.has(ref)
      ? layoutOf(ref)
      : undefined;
  const given = node.children.map((child) => withPlacedViews(layoutOf, app, child, screenFiles, drawn));
  if (ref === undefined || placed === undefined) return { ...node, children: given };
  // A placed view's own layout comes first, then what the screen hands it to show inside.
  const inside = new Set([...drawn, ref]);
  const own = placed.children.map((child) =>
    withPlacedViews(layoutOf, app, under(node.id, child), screenFiles, inside),
  );
  return { ...node, children: [...own, ...given] };
}

/** `node` and everything in it with ids under `parent`, so a placed view's nodes don't take the screen's ids. */
const under = (parent: string, node: LayoutNode): LayoutNode => ({
  ...node,
  id: parent === "" ? node.id : `${parent}/${node.id}`,
  children: node.children.map((child) => under(parent, child)),
});

/** The screen's root alone, for a screen whose layout Designlane couldn't read: Keep then can't hold the layout. */
const unread = (span: CodeSpan) => ({
  layout: { id: "", kind: "other", span, children: [] } satisfies LayoutNode,
  layoutUnavailable: span,
});

const fileStart = (files: readonly string[]): CodeSpan => ({
  file: files[0] ?? "",
  line: 1,
  start: 0,
  end: 0,
});

/** `node` and everything in it, each of the screen's main parts with its label, so reasons can name it. */
const labelled = (node: LayoutNode, labels: ReadonlyMap<string, string>): LayoutNode => {
  const label = labels.get(node.id);
  const children = node.children.map((child) => labelled(child, labels));
  return label === undefined ? { ...node, children } : { ...node, label, children };
};

// A translated string with no text in the app's strings files is told apart by its key.
const stringOf = (use: DesignlaneString): StringUse => ({
  text: use.kind === "literal" ? use.text : (use.text ?? use.key),
  span: use.span,
});

function journeyOf(app: AppView, screen: string): JourneyFacts {
  const links = app.frameworks.flatMap((framework) => framework.links ?? []);
  return {
    screens: [screen],
    actions: links.filter((link) => link.from === screen).map((link) => ({ target: link.to })),
  };
}
