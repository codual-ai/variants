/** Decides what the main button above the phone is for a variant, and wires it to the workspace. */

import { isPullRequestUrl } from "@codual/variants-core/browser";
import type { MainButton, PressedButtonProps, Readiness } from "../asks/main-buttons.js";
import type { GithubStatus } from "../types.js";
import type { PreviewStatus } from "../variant-state.js";
import type { MainProgress } from "./design-actions.js";
import type { WorkspaceModel } from "./use-workspace-model.js";

/** What a button says while it waits for the preview, and when there is none. */
interface PreviewTips {
  readonly wait: string;
  readonly noPreview: string;
}

interface ReadinessInput {
  readonly tips: PreviewTips;
  /** The design's preview: both buttons wait for a real one. */
  readonly preview: PreviewStatus;
  /** How this design's own save or pull request is going. */
  readonly progress: MainProgress;
  /** Why the design gets no pull request; said when there is nothing more pressing to say. */
  readonly noPullRequest: string | undefined;
}

/** Whether Save as branch or Create pull request can be pressed now, and what to say when it can't. */
export function readReadiness({ tips, preview, progress, noPullRequest }: ReadinessInput): Readiness {
  if (progress.kind === "working") return { kind: "working" };
  if (preview.kind === "ready") return { kind: "ready", note: noPullRequest };
  if (preview.kind === "failed" || preview.kind === "fixing") return { kind: "ready", note: tips.noPreview };
  return { kind: "blocked", why: tips.wait };
}

export const CREATE_TIPS: PreviewTips = {
  wait: "Wait for the preview before creating the pull request.",
  noPreview: "No preview. Check the code changes before creating the pull request.",
};

/** Create pull request, at the step its flow is at: not started, working out what would be pushed, or asking. */
function buildCreateButton(model: WorkspaceModel, id: string, preview: PreviewStatus): MainButton {
  const { designActions, pullRequestFlow: flow } = model;
  const step = flow.stepFor(id);
  if (step.kind === "planning") return { kind: "planning" };
  if (step.kind === "asking") {
    return { kind: "confirm", plan: step.plan, onConfirm: flow.confirm, onCancel: flow.cancel };
  }
  const readiness = readReadiness({
    tips: CREATE_TIPS,
    preview,
    progress: designActions.progressOf(id),
    noPullRequest: undefined,
  });
  return { kind: "create", readiness, onCreate: () => flow.start(id) };
}

export const SAVE_TIPS: PreviewTips = {
  wait: "Wait for the preview to save it",
  noPreview: "No preview. Check the code changes before saving it.",
};

/** Save as branch, or Copy branch once the variant is saved. */
function buildSaveButton(model: WorkspaceModel, id: string, preview: PreviewStatus): MainButton {
  const { source, snapshot, designActions } = model;
  const savedAs = snapshot.saved[id];
  if (savedAs !== undefined) return { kind: "copy", branch: savedAs };
  const readiness = readReadiness({
    tips: SAVE_TIPS,
    preview,
    progress: designActions.progressOf(id),
    noPullRequest: explainNoPullRequest(snapshot.project.github),
  });
  return { kind: "save", readiness, onSave: () => void designActions.run("use", id, () => source.use(id)) };
}

/**
 * The main button for the variant on the phone. One with a pull request, open or merged, shows it. On GitHub, one
 * without gets Create pull request, saved as a branch or not, since creating reuses the branch. Elsewhere it is
 * saved as a branch, whose name can then be copied.
 */
export function buildMainButton(model: WorkspaceModel, id: string, preview: PreviewStatus): MainButton {
  const { source, snapshot } = model;
  const pullRequest = snapshot.pullRequests[id];
  // Only ever a pull request's own address on GitHub is opened as a link.
  if (pullRequest !== undefined && isPullRequestUrl(pullRequest.url)) {
    return { kind: "view", url: pullRequest.url };
  }
  const canCreate = snapshot.project.github?.ok === true && source.createPullRequest !== undefined;
  return canCreate ? buildCreateButton(model, id, preview) : buildSaveButton(model, id, preview);
}

const FIXING: Readiness = { kind: "blocked", why: "The agent is fixing this design." };

/** Fix it, beside the main button, for a design that crashes when it opens or doesn't build; undefined for any other. */
export function buildFixButton(
  model: WorkspaceModel,
  id: string,
  preview: PreviewStatus,
): PressedButtonProps | undefined {
  const { source, designActions } = model;
  const fixDesign = source.fixDesign?.bind(source);
  if (fixDesign === undefined) return undefined;
  if (preview.kind === "fixing") return { readiness: FIXING };
  if (preview.kind !== "failed" || preview.brokenIn !== "design") return undefined;
  if (designActions.progressOf(id).kind === "working") return { readiness: { kind: "working" } };
  return {
    readiness: { kind: "ready" },
    onPress: () => void designActions.run("fix", id, () => fixDesign(id)),
  };
}

const SAVED_INSTEAD = "The design is saved as a branch on this computer instead.";

/** Why a design gets no pull request, and what happens instead, while the project isn't on GitHub. */
function explainNoPullRequest(github: GithubStatus | null): string | undefined {
  if (github === null || github.ok) return undefined;
  return `${github.reason} ${SAVED_INSTEAD}`;
}
