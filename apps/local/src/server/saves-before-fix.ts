import { branchHas } from "./repo.js";
import type { WorkspaceState } from "./store.js";

/**
 * Which fixed designs are saved as a branch without their fix, so still have the crash. Read from git after each
 * change, one read at a time, and only for designs that are both fixed and saved.
 */
export class SavesBeforeFix {
  #found = new Set<string>();
  #reading: Promise<void> = Promise.resolve();

  constructor(
    private readonly repo: string,
    private readonly changed: () => void,
  ) {}

  has(screenId: string, variantId: string): boolean {
    return this.#found.has(keyOf(screenId, variantId));
  }

  /** Reads them again, after whatever reads are under way; tells `changed` when the answer is new. */
  readAgain(state: WorkspaceState): Promise<void> {
    this.#reading = this.#reading.then(() => this.#read(state)).catch(() => undefined);
    return this.#reading;
  }

  async #read(state: WorkspaceState) {
    const found = new Set<string>();
    for (const [screenId, { views, saved }] of Object.entries(state.screens)) {
      for (const [variantId, { fixCommit }] of Object.entries(views)) {
        const branch = saved[variantId];
        if (fixCommit === null || branch === undefined) continue;
        if (!(await branchHas(this.repo, branch, fixCommit))) found.add(keyOf(screenId, variantId));
      }
    }
    const isSame = found.size === this.#found.size && [...found].every((key) => this.#found.has(key));
    if (isSame) return;
    this.#found = found;
    this.changed();
  }
}

const keyOf = (screenId: string, variantId: string) => `${screenId}\n${variantId}`;
