/** Decides what the main button above the phone is for a variant, and wires it to the workspace. */

import type { MainButton, Readiness } from "../asks/main-buttons.js";
import type { GithubStatus } from "../types.js";
import type { PreviewStatus } from "../variant-state.js";
import type { MainProgress } from "./pending-action.js";
import type { WorkspaceModel } from "./use-workspace-model.js";

interface ReadinessInput {
  /** The design's preview: saving waits for a real one. */
  readonly preview: PreviewStatus;
  /** How this design's own save is going. */
  readonly progress: MainProgress;
  /** Why the design gets no pull request; said when there is nothing more pressing to say. */
  readonly noPullRequest: string | undefined;
}

/** Whether Save as branch can be pressed now, and what to say when it can't. */
export function readReadiness({ preview, progress, noPullRequest }: ReadinessInput): Readiness {
  if (progress.kind === "working") return { kind: "working" };
  if (preview.kind === "ready") return { kind: "ready", note: noPullRequest };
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
  const readiness = readReadiness({
    preview,
    progress: pending.progressOf(id),
    noPullRequest: explainNoPullRequest(snapshot.project.github),
  });
  return { kind: "save", readiness, onSave: () => void pending.run("use", id, () => source.use(id)) };
}

const SAVED_INSTEAD = "The design is saved as a branch on this computer instead.";

/** Why a design gets no pull request, and what happens instead, while the project isn't on GitHub. */
function explainNoPullRequest(github: GithubStatus | null): string | undefined {
  if (github === null || github.ok) return undefined;
  return `${github.reason} ${SAVED_INSTEAD}`;
}
