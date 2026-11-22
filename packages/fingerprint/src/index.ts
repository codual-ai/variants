export type { Comparison } from "./changes.js";
export { changedAspects, compare, type ScreenComparison } from "./compare.js";
export {
  type CodeSpan,
  codeSpanSchema,
  colorUseSchema,
  dimensionUseSchema,
  type FileTokens,
  fileTokensSchema,
  fontUseSchema,
  type JourneyAction,
  type JourneyFacts,
  journeyFactsSchema,
  LAYOUT_KINDS,
  type LayoutKind,
  type LayoutNode,
  layoutNodeSchema,
  type ScreenFacts,
  type StringUse,
  screenFactsSchema,
  stringUseSchema,
  type TokenGroup,
  type TokenRef,
  type TokenUse,
  type TypeValue,
  tokenRefSchema,
  typeStyleUseSchema,
  typeValueSchema,
} from "./facts.js";
export { type DecodedImage, differenceHash, hashDistance } from "./image-hash.js";
export { checkKeep, type KeepViolation, layoutUnavailable } from "./keep-check.js";
export { differingChoices, isNearCopy, MIN_DIFFERING_CHOICES, SAME_RENDER_DISTANCE } from "./near-copy.js";
export { MAX_MATCHED_SECTIONS, sectionsOf } from "./sections.js";
export { outsideSelectionChanged } from "./selection.js";
export { MAX_LAYOUT_DEPTH } from "./shapes.js";
