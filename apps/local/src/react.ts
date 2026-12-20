// The Codual Variants panel for React hosts that draw the phone themselves, such as the Codual desktop app. Import
// "@codual/variants/react/styles.css" from a Tailwind CSS v4 stylesheet too; that file lists the theme variables the
// panel uses.

export type {
  PreviewStatus,
  PreviewStep,
  ShownDesign,
  VariantsModel,
  VariantsModelOptions,
  VariantsSnapshot,
  VariantsSource,
} from "@codual/variants-react";
export {
  DesignSelector,
  SelectorSections,
  shownDesign,
  stepLabel,
  useVariantsModel,
  VariantsPanel,
} from "@codual/variants-react";
/** Checks a snapshot that came from the workspace, for a host that receives them itself. */
export { snapshotSchema } from "./api.js";
export {
  type Answer,
  type ConnectedSource,
  variantsActions,
  type WorkspaceTransport,
} from "./client/workspace-source.js";
