import { homedir } from "node:os";
import path from "node:path";

/**
 * Where Variance keeps its render harnesses, the host app and its simulator list. `VARIANTS_CACHE_DIR`
 * overrides it; deleting the folder (or `variance-render clean`) removes everything.
 */
export function defaultCacheDir(): string {
  const override = process.env.VARIANTS_CACHE_DIR;
  if (override !== undefined && override !== "") return path.resolve(override);
  if (process.platform === "darwin") return path.join(homedir(), "Library", "Caches", "variance");
  return path.join(process.env.XDG_CACHE_HOME || path.join(homedir(), ".cache"), "variance");
}
