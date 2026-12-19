import { readFile, rename, stat, writeFile } from "node:fs/promises";
import { z } from "zod";
import type { AppBuild } from "./app-build.js";

const savedSchema = z.strictObject({
  madeFrom: z.string(),
  app: z
    .object({
      appPath: z.string(),
      bundleId: z.string(),
      moduleName: z.string(),
      builtAt: z.number(),
      compileArguments: z.array(z.string()),
      moduleOf: z.array(z.tuple([z.string(), z.string()])),
    })
    .nullable(),
});

/** What a project built: its app, or `undefined` when it makes none. */
export interface Built {
  app: AppBuild | undefined;
}

/**
 * What the project built, as `saveBuild` noted it in `file`, if it was made from the same code and Xcode, as
 * `madeFrom` names them, and its app is still there. A note that can't be read only means building again.
 */
export async function savedBuild(file: string, madeFrom: string): Promise<Built | undefined> {
  try {
    const saved = savedSchema.parse(JSON.parse(await readFile(file, "utf8")));
    if (saved.madeFrom !== madeFrom) return undefined;
    if (saved.app === null) return { app: undefined };
    await stat(saved.app.appPath);
    return { app: { ...saved.app, moduleOf: new Map(saved.app.moduleOf) } };
  } catch {
    return undefined;
  }
}

/** Notes what the project built, whole or not at all, so Xcode isn't asked again while nothing has changed. */
export async function saveBuild(file: string, madeFrom: string, { app }: Built): Promise<void> {
  const saved: z.input<typeof savedSchema> = {
    madeFrom,
    app:
      app === undefined
        ? null
        : { ...app, compileArguments: [...app.compileArguments], moduleOf: [...app.moduleOf] },
  };
  await writeFile(`${file}.part`, JSON.stringify(saved));
  await rename(`${file}.part`, file);
}
