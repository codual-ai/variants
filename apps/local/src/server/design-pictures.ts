/** Commits a design's before and after pictures on its branch, for its pull request to show. */

import { git } from "@codual/variants-runner";
import { commitOn } from "./apply-variant.js";
import { DESIGN_REF_UPDATE } from "./design-branch.js";

export const SIDES = ["before", "after"] as const;
export type Side = (typeof SIDES)[number];

/** The pictures in the design's branch: the commit that has them, each one's path there, and why none is, if so. */
export type CommittedPictures = { commit: string; skipped?: string } & Partial<Record<Side, string>>;

/** The screen before and after, as PNG files on this computer; undefined where there is no picture. */
export type PictureFiles = Record<Side, string | undefined>;

export interface DesignPictures {
  repo: string;
  /** The design's branch. */
  branch: string;
  name: string;
  pictures: PictureFiles;
}

/** Where a design's picture goes in its branch: `.codual/design/plans-first/before.png`. */
const pathIn = (branch: string, side: Side) => `.codual/${branch}/${side}.png`;

/** The branch's last commit, and the worktree it is checked out in, or "" when in none. */
async function tipOf(repo: string, branch: string): Promise<{ tip: string; checkedOutIn: string }> {
  const format = "--format=%(objectname)%00%(worktreepath)";
  const out = await git(repo, ["for-each-ref", format, `refs/heads/${branch}`]);
  const [tip = "", checkedOutIn = ""] = out.trimEnd().split("\0");
  return { tip, checkedOutIn };
}

/** Stores a picture's bytes in the repository, as they are, and returns the id git gives them. */
async function stored(repo: string, picture: string): Promise<string> {
  return (await git(repo, ["hash-object", "-w", "--no-filters", "--", picture])).trim();
}

/** Whether `commit` already has exactly these bytes at `file`. */
async function hasAt(repo: string, commit: string, file: string, blob: string): Promise<boolean> {
  const there = await git(repo, ["rev-parse", "--verify", "--quiet", `${commit}:${file}`]).catch(() => "");
  return there.trim() === blob;
}

/**
 * Puts the pictures in the design's branch, under `.codual/<branch>/`, in a commit of their own after the design's,
 * so it can be dropped before merging. None is made when they are there already, or while the branch is checked
 * out, whose files a new commit would leave behind: the result says so.
 */
export async function commitPictures(design: DesignPictures): Promise<CommittedPictures> {
  const { repo, branch, name, pictures } = design;
  const { tip, checkedOutIn } = await tipOf(repo, branch);
  if (checkedOutIn !== "") {
    return { commit: tip, skipped: `The pictures were left out, because ${branch} was checked out.` };
  }
  const files: Partial<Record<Side, string>> = {};
  const entries: string[] = [];
  let isAllThere = true;
  for (const side of SIDES) {
    const picture = pictures[side];
    if (picture === undefined) continue;
    const file = pathIn(branch, side);
    const blob = await stored(repo, picture);
    if (!(await hasAt(repo, tip, file, blob))) isAllThere = false;
    // A line for `git update-index --index-info`: a plain file's mode, its bytes' id, and its path.
    entries.push(`100644 ${blob}\t${file}\0`);
    files[side] = file;
  }
  if (isAllThere) return { commit: tip, ...files };
  const commit = await commitOn(repo, tip, entries.join(""), `Design pictures: ${name}`);
  // The old value makes git refuse when the branch moved meanwhile.
  await git(repo, [...DESIGN_REF_UPDATE, `refs/heads/${branch}`, commit, tip]);
  return { commit, ...files };
}
