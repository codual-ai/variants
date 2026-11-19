import { lstatSync, realpathSync, statSync } from "node:fs";
import path from "node:path";

const PATH_SEPARATOR = /[\\/]/;
// Windows ignores trailing dots and spaces, and macOS ignores case, so `.GIT.` is still `.git`. Windows also
// reaches .git through its short name (GIT~1) and through stream suffixes (.git::$INDEX_ALLOCATION).
const GIT_FOLDER = /^(\.git[. ]*|git~\d+)(:.*)?$/i;

/**
 * Resolves a path an agent supplied to its real location inside `root`, or throws. Symlinks are
 * followed before the check, and the file doesn't need to exist, so this is safe to call before a write.
 */
export function resolveInside(root: string, rel: string): string {
  if (rel.includes("\0")) throw refusal(rel, "it contains a null byte");
  const realRoot = realpathSync(root);
  const target = realLocation(path.resolve(realRoot, rel));
  if (target === "unsafe") throw refusal(rel, "it can't be checked safely");
  const back = path.relative(realRoot, target);
  if (back === "" || back === ".." || back.startsWith(`..${path.sep}`) || path.isAbsolute(back)) {
    throw refusal(rel, "it is outside the project");
  }
  // A symlink inside the project can still lead into .git.
  if (isInsideGit(back)) throw refusal(rel, "it is inside .git");
  return target;
}

const isInsideGit = (rel: string) => rel.split(PATH_SEPARATOR).some((part) => GIT_FOLDER.test(part));

const refusal = (rel: string, reason: string) => new Error(`Refusing ${JSON.stringify(rel)}: ${reason}.`);

/**
 * Follows every symlink on the way to `abs`, keeping the parts that don't exist yet. "unsafe" covers
 * anything a write could be redirected through: a broken symlink, a file used as a folder, or a folder
 * we aren't allowed to look into.
 */
function realLocation(abs: string): string | "unsafe" {
  const missing: string[] = [];
  let existing = abs;
  try {
    while (!exists(existing)) {
      missing.unshift(path.basename(existing));
      existing = path.dirname(existing);
    }
    if (missing.length > 0 && !statSync(existing).isDirectory()) return "unsafe";
    return path.join(realpathSync(existing), ...missing);
  } catch {
    return "unsafe";
  }
}

/** Only "no such file" means missing; any other error is thrown so the caller refuses. */
function exists(location: string): boolean {
  try {
    lstatSync(location);
    return true;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return false;
    throw error;
  }
}
