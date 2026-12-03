/** Draws the main button above the phone for the state it is in. */

import { CopyBranchButton, type MainButton, SaveBranchButton } from "../asks/main-buttons.js";

export function MainActionButton({ button }: { readonly button: MainButton }) {
  if (button.kind === "copy") return <CopyBranchButton branch={button.branch} />;
  return <SaveBranchButton readiness={button.readiness} onPress={button.onSave} />;
}
