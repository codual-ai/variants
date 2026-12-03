/** Decides what the main button above the phone is for a variant, and wires it to the workspace. */

import type { MainButton, Readiness } from "../asks/main-buttons.js";
import type { PreviewStatus } from "../variant-state.js";
import type { MainProgress } from "./pending-action.js";
import type { WorkspaceModel } from "./use-workspace-model.js";

interface ReadinessInput {
  /** The design's preview: saving waits for a real one. */
  readonly preview: PreviewStatus;
  /** How this design's own save is going. */
  readonly progress: MainProgress;
}

/** Whether Save as branch can be pressed now, and what to say when it can't. */
export function readReadiness({ preview, progress }: ReadinessInput): Readiness {
  if (progress.kind === "working") return { kind: "working" };
  if (preview.kind === "ready") return { kind: "ready" };
  if (preview.kind === "failed") {
    return { kind: "ready", note: "No preview. Check the code changes before saving it." };
  }
  return { kind: "blocked", why: "Wait for the preview to save it" };
}

/** The main button for the variant on the phone: it is saved as a branch, whose name can then be copied. */
export function buildMainButton(model: WorkspaceModel, id: string, preview: PreviewStatus): MainButton {
  const { source, snapshot, pending } = model;
  const savedAs = snapshot.saved[id];
  if (savedAs !== undefined) return { kind: "copy", branch: savedAs };
  const readiness = readReadiness({ preview, progress: pending.progressOf(id) });
  return { kind: "save", readiness, onSave: () => void pending.run("use", id, () => source.use(id)) };
}
