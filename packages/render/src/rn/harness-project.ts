import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { resolveInside } from "@codual/variants-core";
import { z } from "zod";
import { isMissingFile } from "../missing-file.js";

const run = promisify(execFile);
const HARNESS_FOLDER = path.join("harness", "rn");

export const harnessRoot = (cacheDir: string) => path.join(cacheDir, HARNESS_FOLDER);
const TEMPLATE = fileURLToPath(new URL("../../harness/rn/", import.meta.url));
const TEMPLATE_FILES = ["package.json", "app.json", "index.js", "App.js", "metro.config.js", "fake.js"];
const INSTALLED_MARKER = ".installed";
const packageSchema = z.object({ dependencies: z.record(z.string(), z.string()) });

export interface HarnessProject {
  root: string;
  /** Packages the harness installs; imports of anything else are stubbed. */
  provided: ReadonlySet<string>;
}

/** The packages the harness template installs, read from its package.json. */
async function providedPackages(): Promise<ReadonlySet<string>> {
  const manifest = packageSchema.parse(
    JSON.parse(await readFile(path.join(TEMPLATE, "package.json"), "utf8")),
  );
  return new Set(Object.keys(manifest.dependencies));
}

/**
 * Codual's own React Native project in the cache: the template copied in and its packages installed with
 * install scripts off. The user's app is never built or run; only the screen's files are copied in later.
 */
export async function prepareHarness(cacheDir: string): Promise<HarnessProject> {
  const root = harnessRoot(cacheDir);
  await mkdir(root, { recursive: true });
  for (const file of TEMPLATE_FILES) await copyFile(path.join(TEMPLATE, file), resolveInside(root, file));
  const manifest = await readFile(path.join(TEMPLATE, "package.json"), "utf8");
  const wanted = createHash("sha256").update(manifest).digest("hex");
  if ((await installedVersion(root)) !== wanted) await installPackages(root, wanted);
  // Metro reports files by their real path, so the root is too (temp folders on macOS sit behind /var).
  return { root: await realpath(root), provided: await providedPackages() };
}

async function installedVersion(root: string): Promise<string | undefined> {
  try {
    return (await readFile(path.join(root, INSTALLED_MARKER), "utf8")).trim();
  } catch (error) {
    if (isMissingFile(error)) return undefined;
    throw error;
  }
}

async function installPackages(root: string, version: string) {
  const npmCache = path.join(root, ".npm-cache");
  try {
    await run(
      "npm",
      ["install", "--ignore-scripts", "--no-audit", "--no-fund", "--loglevel=error", "--cache", npmCache],
      { cwd: root, maxBuffer: 32 * 1024 * 1024 },
    );
  } catch (error) {
    const detail =
      error instanceof Error && "stderr" in error ? String(error.stderr).trim().slice(-2_000) : "";
    throw new Error(`Couldn't install the render harness's packages. ${detail}`.trim());
  } finally {
    // The packages are installed; the download cache would only double the disk used.
    await rm(npmCache, { recursive: true, force: true });
  }
  await writeFile(path.join(root, INSTALLED_MARKER), `${version}\n`);
}
