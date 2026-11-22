import { z } from "zod";

/**
 * Facts about one screen, mirroring the shapes `designlane/read` returns: `FileTokens` and its uses match
 * `app.tokensIn(path, text?)`, so a variant's facts come from `app.withChanges({...}).tokensIn(path)` with no
 * adapter. Objects aren't strict, so Designlane can send more fields than these comparisons need.
 */

/** A stretch of a file: offsets into its text in UTF-16 code units, `start` inclusive and `end` exclusive. */
export const codeSpanSchema = z.object({
  file: z.string().min(1),
  line: z.number().int().positive(),
  start: z.number().int().nonnegative(),
  end: z.number().int().nonnegative(),
});

export const tokenRefSchema = z.object({
  /** As tokens.json keys it; for a use Designlane can't resolve, the expression as written (`theme.tintColor`). */
  key: z.string().min(1),
  reference: z.string().optional(),
  theme: z.string().optional(),
});

export const typeValueSchema = z.object({
  family: z.string().optional(),
  /** In points (sp on Android). */
  size: z.number().optional(),
  /** 100 to 900. */
  weight: z.number().optional(),
});

/**
 * One place the code uses a design value: through a token, or written in place when `token` is absent. `value` is
 * the resolved value, so a theme edit shows where the token's name stays the same; a token Designlane can't
 * resolve has none, and is compared by its key.
 */
const useOf = <Value extends z.ZodType>(value: Value) =>
  z
    .object({ token: tokenRefSchema.optional(), value: value.optional(), span: codeSpanSchema })
    .refine(
      (use) => use.token !== undefined || use.value !== undefined,
      "A use needs a token, a value or both.",
    );

export const colorUseSchema = useOf(z.string());
export const typeStyleUseSchema = useOf(typeValueSchema);
export const fontUseSchema = useOf(z.string());
export const dimensionUseSchema = useOf(z.number());

/** One file's token uses, or a screen's: the `FileTokens` of each file in `app.filesFor(screen)`, joined. */
export const fileTokensSchema = z.object({
  framework: z.enum(["swiftui", "compose", "react-native"]),
  /** `#rrggbb` or `#rrggbbaa`. */
  colors: z.array(colorUseSchema),
  typeStyles: z.array(typeStyleUseSchema),
  /** Custom font families, by name. */
  fonts: z.array(fontUseSchema),
  /** In points (dp on Android). */
  spacing: z.array(dimensionUseSchema),
  radii: z.array(dimensionUseSchema),
});

export const LAYOUT_KINDS = [
  "stack-v",
  "stack-h",
  "stack-z",
  "grid",
  "list",
  "lazy-list",
  "lazy-grid",
  "scroll",
  "tabs",
  "nav",
  "form",
  "section",
  "toolbar",
  "repeat",
  "conditional",
  "view-ref",
  "text",
  "button",
  "image",
  "input",
  "spacer",
  "other",
] as const;

/** Kinds that only show content; every other kind arranges its children. */
export const LEAF_KINDS: ReadonlySet<LayoutKind> = new Set(["text", "button", "image", "input", "spacer"]);

export interface LayoutNode {
  /** Path-based, such as `stack-v/list`, so it survives edits elsewhere in the file; the screen itself is "". */
  id: string;
  kind: LayoutKind;
  span: CodeSpan;
  /** For a `view-ref`, the screen or view it shows, by Designlane id. */
  ref?: string | undefined;
  /** For one of the screen's main parts, its name as the Selector shows it, such as "Plans section". */
  label?: string | undefined;
  children: readonly LayoutNode[];
}

export const layoutNodeSchema: z.ZodType<LayoutNode> = z.object({
  id: z.string(),
  kind: z.enum(LAYOUT_KINDS),
  span: codeSpanSchema,
  ref: z.string().min(1).optional(),
  label: z.string().min(1).optional(),
  get children() {
    return z.array(layoutNodeSchema).readonly();
  },
});

export const stringUseSchema = z.object({ text: z.string(), span: codeSpanSchema });

export const journeyFactsSchema = z.object({
  /** The screens of the flow, by Designlane screen id. */
  screens: z.array(z.string().min(1)),
  /** What the user can tap to leave the screen, and where it leads. Without a span, it counts as outside any part. */
  actions: z.array(
    z.object({
      label: z.string().optional(),
      target: z.string().min(1),
      span: codeSpanSchema.optional(),
    }),
  ),
});

/** A 64-bit difference hash of a render, as 16 lowercase hex digits (see `differenceHash`). */
export const renderHashSchema = z.string().regex(/^[0-9a-f]{16}$/);

export const screenFactsSchema = z.object({
  tokens: fileTokensSchema,
  layout: layoutNodeSchema,
  /**
   * Where Designlane stopped reading the screen's layout, when it couldn't: `layout` is then only the screen's root,
   * with no sections, and Keep can't hold the layout.
   */
  layoutUnavailable: codeSpanSchema.optional(),
  strings: z.array(stringUseSchema),
  journey: journeyFactsSchema,
  renderHash: renderHashSchema.optional(),
});

export type CodeSpan = z.infer<typeof codeSpanSchema>;
export type TokenRef = z.infer<typeof tokenRefSchema>;
export type TypeValue = z.infer<typeof typeValueSchema>;
export type FileTokens = z.infer<typeof fileTokensSchema>;
export type TokenGroup = (typeof TOKEN_GROUPS)[number];
/** One use, with its group's value type: a color's `string`, a type style's `TypeValue`, a spacing's `number`. */
export type TokenUse<Group extends TokenGroup = TokenGroup> = FileTokens[Group][number];
export type LayoutKind = (typeof LAYOUT_KINDS)[number];
export type StringUse = z.infer<typeof stringUseSchema>;
export type JourneyFacts = z.infer<typeof journeyFactsSchema>;
export type JourneyAction = JourneyFacts["actions"][number];
export type ScreenFacts = z.infer<typeof screenFactsSchema>;

export const TOKEN_GROUPS = ["colors", "typeStyles", "fonts", "spacing", "radii"] as const;
