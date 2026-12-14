// The Codual Variants panel for React hosts that draw the phone themselves, such as the Codual desktop app. Import
// "@codual/variants/react/styles.css" from a Tailwind CSS v4 stylesheet too; that file lists the theme variables the
// panel uses.

export type {
  ActionOutcome,
  AskRequest,
  CreatePullRequestOptions,
  PlanOutcome,
  PreviewPhase,
  PreviewStatus,
  ScreenImage,
  ShownDesign,
  VariantDetails,
  VariantsModel,
  VariantsPanelProps,
  VariantsSnapshot,
  VariantsSource,
} from "@codual/variants-react";
export { shownDesign, useVariantsModel, VariantsPanel } from "@codual/variants-react";
