import type {
  CodeSpan,
  FileTokens,
  JourneyAction,
  LayoutKind,
  LayoutNode,
  ScreenFacts,
  StringUse,
  TokenGroup,
  TokenRef,
  TypeValue,
} from "../../src/index.js";

/**
 * Hand-written facts for a paywall, as Designlane would read them on each platform. A screen is described once,
 * platform-neutrally, as a tree of parts; `factsFor` lays it out as one file per platform, a part per line, so an
 * edit to one part shifts the offsets of everything after it, as a real edit does.
 */

export type ThemeToken =
  | "brand"
  | "accent"
  | "surface"
  | "ink"
  | "muted"
  | "title"
  | "body"
  | "label"
  | "family"
  | "gap"
  | "padding"
  | "corner";

export type Value = string | number | TypeValue;

export type Use = ThemeToken | { group: TokenGroup; raw: Value };

export interface Part {
  kind: LayoutKind;
  text?: string;
  uses?: readonly Use[];
  /** Where tapping the part leads. */
  action?: string;
  /** The view a `view-ref` part shows. */
  ref?: string;
  children?: readonly Part[];
}

export type Theme = Readonly<Record<ThemeToken, Value>>;

export const THEME = {
  brand: "#0a84ff",
  accent: "#ff9f0a",
  surface: "#ffffff",
  ink: "#111111",
  muted: "#6b6b6b",
  title: { family: "Inter", size: 34, weight: 700 },
  body: { family: "Inter", size: 17, weight: 400 },
  label: { family: "Inter", size: 17, weight: 600 },
  family: "Inter",
  gap: 16,
  padding: 24,
  corner: 12,
} satisfies Theme;

const GROUP_OF: Readonly<Record<ThemeToken, TokenGroup>> = {
  brand: "colors",
  accent: "colors",
  surface: "colors",
  ink: "colors",
  muted: "colors",
  title: "typeStyles",
  body: "typeStyles",
  label: "typeStyles",
  family: "fonts",
  gap: "spacing",
  padding: "spacing",
  corner: "radii",
};

interface PlatformStyle {
  file: string;
  calls: Partial<Record<LayoutKind, string>>;
  keys: Readonly<Record<ThemeToken, string>>;
}

export const PLATFORMS = {
  swiftui: {
    file: "Shop/Paywall/PaywallView.swift",
    calls: {
      scroll: "ScrollView",
      "stack-v": "VStack",
      "stack-h": "HStack",
      "stack-z": "ZStack",
      grid: "LazyVGrid",
    },
    keys: {
      brand: "brandPrimary",
      accent: "accent",
      surface: "surface",
      ink: "textPrimary",
      muted: "textSecondary",
      title: "largeTitle",
      body: "body",
      label: "headline",
      family: "Inter",
      gap: "spacing.md",
      padding: "spacing.lg",
      corner: "radius.card",
    },
  },
  compose: {
    file: "app/src/main/java/com/shop/paywall/PaywallScreen.kt",
    calls: {
      scroll: "Column",
      "stack-v": "Column",
      "stack-h": "Row",
      "stack-z": "Box",
      grid: "LazyVerticalGrid",
    },
    keys: {
      brand: "primary",
      accent: "tertiary",
      surface: "surface",
      ink: "onSurface",
      muted: "onSurfaceVariant",
      title: "headlineLarge",
      body: "bodyLarge",
      label: "labelLarge",
      family: "Inter",
      gap: "spacingMedium",
      padding: "spacingLarge",
      corner: "cornerMedium",
    },
  },
  "react-native": {
    file: "src/screens/PaywallScreen.tsx",
    calls: {
      scroll: "ScrollView",
      "stack-v": "View",
      "stack-h": "View",
      "stack-z": "View",
      grid: "FlatList",
    },
    keys: {
      brand: "colors.brand",
      accent: "colors.accent",
      surface: "colors.background",
      ink: "colors.text",
      muted: "colors.textMuted",
      title: "typography.title",
      body: "typography.body",
      label: "typography.button",
      family: "fonts.sans",
      gap: "space.md",
      padding: "space.lg",
      corner: "radii.md",
    },
  },
} satisfies Record<string, PlatformStyle>;

export type PlatformName = keyof typeof PLATFORMS;
export const PLATFORM_NAMES = Object.keys(PLATFORMS) as PlatformName[];

const LINE_WIDTH = 100;
const USE_COLUMN = 10;
const USE_WIDTH = 8;
const TEXT_COLUMN = 60;

/** The facts Designlane would read from `screen` written in `platform`'s file, with `theme`'s values. */
export function factsFor(platform: PlatformName, screen: Part, theme: Theme = THEME): ScreenFacts {
  const style: PlatformStyle = PLATFORMS[platform];
  const tokens: FileTokens = {
    framework: platform,
    colors: [],
    typeStyles: [],
    fonts: [],
    spacing: [],
    radii: [],
  };
  const strings: StringUse[] = [];
  const actions: JourneyAction[] = [];
  let line = 1;
  const at = (start: number, end: number): CodeSpan => ({ file: style.file, line, start, end });

  const visit = (part: Part, id: string): LayoutNode => {
    const open = line * LINE_WIDTH;
    for (const [index, use] of (part.uses ?? []).entries()) {
      const start = open + USE_COLUMN + index * USE_WIDTH;
      const span = at(start, start + USE_WIDTH - 1);
      if (typeof use === "string") addUse(tokens, GROUP_OF[use], { key: style.keys[use] }, theme[use], span);
      else addUse(tokens, use.group, undefined, use.raw, span);
    }
    if (part.text !== undefined) {
      strings.push({ text: part.text, span: at(open + TEXT_COLUMN, open + TEXT_COLUMN + part.text.length) });
    }
    const openLine = line;
    line++;
    const children = (part.children ?? []).map((child, index) =>
      visit(child, `${id}/${callOf(child.kind, style)}[${index}]`),
    );
    if (children.length > 0) line++;
    const span: CodeSpan = { file: style.file, line: openLine, start: open, end: line * LINE_WIDTH - 1 };
    if (part.action !== undefined) {
      actions.push(
        part.text === undefined
          ? { target: part.action, span }
          : { label: part.text, target: part.action, span },
      );
    }
    return { id, kind: part.kind, span, ...(part.ref === undefined ? {} : { ref: part.ref }), children };
  };

  const layout = visit(screen, `${callOf(screen.kind, style)}[0]`);
  return { tokens, layout, strings, journey: { screens: ["paywall"], actions } };
}

/** Adds a use to its group, checking that the value has the group's type, as Designlane's would. */
function addUse(
  tokens: FileTokens,
  group: TokenGroup,
  token: TokenRef | undefined,
  value: Value,
  span: CodeSpan,
) {
  const base = token === undefined ? { span } : { token, span };
  if (group === "typeStyles" && typeof value === "object") tokens.typeStyles.push({ ...base, value });
  else if ((group === "spacing" || group === "radii") && typeof value === "number")
    tokens[group].push({ ...base, value });
  else if ((group === "colors" || group === "fonts") && typeof value === "string")
    tokens[group].push({ ...base, value });
  else throw new Error(`A ${group} value can't be ${JSON.stringify(value)}.`);
}

const callOf = (kind: LayoutKind, style: PlatformStyle): string => style.calls[kind] ?? capitalized(kind);

const capitalized = (kind: string) => kind.charAt(0).toUpperCase() + kind.slice(1);

/** A copy of `screen` with the part at `path` replaced by what `edit` returns. */
export function editPart(screen: Part, path: readonly number[], edit: (part: Part) => Part): Part {
  const [index, ...rest] = path;
  if (index === undefined) return edit(screen);
  const children = [...(screen.children ?? [])];
  children[index] = editPart(children[index]!, rest, edit);
  return { ...screen, children };
}
