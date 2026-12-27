import { z } from "zod";

const MIN_FLOW_SCREENS = 2;
const MAX_FLOW_SCREENS = 6;

export const platformSchema = z.enum(["ios", "android", "react-native"]);

export const variantStatusSchema = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("drafting") }),
  /** Passed Codual's checks, not yet built. */
  z.strictObject({ state: z.literal("accepted") }),
  z.strictObject({ state: z.literal("built") }),
  z.strictObject({ state: z.literal("rejected"), reason: z.string().min(1) }),
  z.strictObject({ state: z.literal("failed"), reason: z.string().min(1) }),
]);

const MAX_HIERARCHY_LENGTH = 200;
const hierarchyPart = z.string().trim().min(1).max(MAX_HIERARCHY_LENGTH);

/** What a design puts first, its main action and where it sits, and the order of its content. */
export const hierarchySchema = z.strictObject({
  first: hierarchyPart,
  action: hierarchyPart,
  order: hierarchyPart,
});

/** How long a name the person gives a variant may be. */
export const MAX_VARIANT_NAME = 60;

/** How long a screen's name, as the page shows it, may be; a longer one is cut to this. */
export const MAX_SCREEN_NAME = 120;

/** A screen's name as the page shows it, such as "Plans" or "Account settings". */
export const screenNameSchema = z.string().trim().min(1).max(MAX_SCREEN_NAME);

export const variantSchema = z.strictObject({
  id: z.string().min(1),
  parent: z.string().min(1).nullable(),
  branch: z.string().min(1),
  /** The direction's name, as the agent planned it; the root has none. */
  label: z.string().min(1).optional(),
  /** What the direction bets on, in one sentence for the user, as the agent planned it. */
  summary: z.string().min(1).optional(),
  /** The direction's concept, a short name for its bet, as the agent planned it. */
  concept: z.string().min(1).optional(),
  hierarchy: hierarchySchema.optional(),
  platforms: z
    .array(platformSchema)
    .min(1)
    .refine((platforms) => new Set(platforms).size === platforms.length, "Platforms must not repeat."),
  status: variantStatusSchema,
});

/**
 * Variants are stored in the order they were added, so every parent comes before its children: the first is
 * the root (the app as it was) and the tree can't contain a cycle.
 */
export const treeSchema = z
  .strictObject({
    current: z.string().min(1),
    variants: z.array(variantSchema).min(1),
  })
  .superRefine((tree, context) => {
    const seen = new Set<string>();
    tree.variants.forEach((variant, index) => {
      if (seen.has(variant.id)) {
        context.addIssue({ code: "custom", message: `Variant ${variant.id} appears twice.` });
      }
      if (index === 0 && variant.parent !== null) {
        context.addIssue({
          code: "custom",
          message: "The first variant must be the root, with no parent.",
        });
      }
      if (index > 0 && (variant.parent === null || !seen.has(variant.parent))) {
        context.addIssue({
          code: "custom",
          message: `Variant ${variant.id} must come after its parent, and only the first has none.`,
        });
      }
      seen.add(variant.id);
    });
    if (!seen.has(tree.current)) {
      context.addIssue({
        code: "custom",
        message: `The current variant ${tree.current} isn't in the tree.`,
      });
    }
  });

export const keepSchema = z.strictObject({
  /** The idea the screen bets on; a Keep saved before concepts could be fixed leaves it free. */
  concept: z.boolean().default(false),
  layout: z.boolean(),
  look: z.boolean(),
  text: z.boolean(),
  journey: z.boolean(),
});

export const selectionSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("screen"), screen: z.string().min(1) }),
  z.strictObject({ kind: z.literal("part"), screen: z.string().min(1), part: z.string().min(1) }),
  z.strictObject({
    kind: z.literal("flow"),
    screens: z.array(z.string().min(1)).min(MIN_FLOW_SCREENS).max(MAX_FLOW_SCREENS),
  }),
]);

export type Platform = z.infer<typeof platformSchema>;
export type VariantStatus = z.infer<typeof variantStatusSchema>;
export type Variant = z.infer<typeof variantSchema>;
export type Tree = z.infer<typeof treeSchema>;
export type Keep = z.infer<typeof keepSchema>;
export type Hierarchy = z.infer<typeof hierarchySchema>;
export type Selection = z.infer<typeof selectionSchema>;
