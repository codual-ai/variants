import { git } from "@codual/variants-runner";

/** How a design's branch is written: the ref itself, never a branch it was made to point at. */
export const DESIGN_REF_UPDATE = ["update-ref", "--no-deref"] as const;

/** The branch whose name would stop git from holding any `design/…` branch. */
export const DESIGN_FOLDER = "design";
const MAX_SLUG_LENGTH = 50;
/** How many branches may share a design's name: `design/warm-glow`, then `-2` up to this. */
export const MAX_SAME_NAME = 20;
const NOT_LETTERS_OR_DIGITS = /[^\p{L}\p{M}\p{N}]+/gu;
const EDGE_HYPHENS = /^-+|-+$/g;
const UNNAMED = "untitled";

/** A design's name as the end of a branch name: "Warm glow, table!" is "warm-glow-table". */
export function slugOf(name: string): string {
  const words = name.toLowerCase().replace(NOT_LETTERS_OR_DIGITS, "-").replace(EDGE_HYPHENS, "");
  const slug = [...words].slice(0, MAX_SLUG_LENGTH).join("").replace(EDGE_HYPHENS, "");
  return slug === "" ? UNNAMED : slug;
}

export function hasBranch(repo: string, branch: string): Promise<boolean> {
  return git(repo, ["show-ref", "--verify", "--quiet", `refs/heads/${branch}`]).then(
    () => true,
    () => false,
  );
}

/** Whether git has no room for `branch`: it exists, or branches under its name (`design/test/child`) do. */
async function isTaken(repo: string, branch: string): Promise<boolean> {
  const under = await git(repo, ["for-each-ref", "--count=1", "--format=%(refname)", `refs/heads/${branch}`]);
  return under.trim() !== "";
}

/** The `design/…` branches the repository has. */
export async function designBranches(repo: string): Promise<string[]> {
  const out = await git(repo, [
    "for-each-ref",
    "--format=%(refname:lstrip=2)",
    `refs/heads/${DESIGN_FOLDER}`,
  ]);
  return out.split("\n").filter((branch) => branch !== "");
}

/**
 * The first branch for a design named `name` that the repository has room for: `design/warm-glow-table`, then
 * `design/warm-glow-table-2`. Undefined when `MAX_SAME_NAME` of them are taken.
 */
export async function freeDesignBranch(repo: string, name: string): Promise<string | undefined> {
  const first = `${DESIGN_FOLDER}/${slugOf(name)}`;
  for (let count = 1; count <= MAX_SAME_NAME; count++) {
    const branch = count === 1 ? first : `${first}-${count}`;
    if (!(await isTaken(repo, branch))) return branch;
  }
  return undefined;
}
