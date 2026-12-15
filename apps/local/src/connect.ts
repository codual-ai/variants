// Codual Variants for other programs, such as the Codual desktop app. Start Variants on a project with
// `variants --no-open`, then connect to it here: the connection sees what the page sees and acts as the page does.

import { connectWorkspace, type WorkspaceConnection } from "./chat/workspace-client.js";
import { gitRoot } from "./server/repo.js";
import { readSessionFile, sessionFileFor } from "./session-file.js";

export {
  API,
  type AskRequestBody,
  askRequestSchema,
  type DesignCommits,
  designCommitsSchema,
  openRequestSchema,
  type PreviewPhase,
  pickRequestSchema,
  pullRequestRequestSchema,
  type Snapshot,
  type StartedAsk,
  snapshotSchema,
  starRequestSchema,
  startedAskSchema,
  variantRequestSchema,
} from "./api.js";
export type { WorkspaceConnection } from "./chat/workspace-client.js";

/**
 * Connects to the Variants workspace running on the project that holds `folder`. Undefined when none is running
 * there, or its session file isn't private to this user. Connecting and each request give up after `timeoutMs`;
 * finding the project's root first, with git, isn't counted.
 */
export async function connectToProject(
  folder: string,
  timeoutMs: number,
): Promise<WorkspaceConnection | undefined> {
  const lookup = await readSessionFile(sessionFileFor(await gitRoot(folder)));
  return lookup.found ? connectWorkspace(lookup.session, timeoutMs) : undefined;
}
