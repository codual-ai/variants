import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import * as simulator from "../simulator.js";
import type { AppBuild } from "./app-build.js";

/** Which build Codual last installed, on which simulator, and where the simulator put it. */
const INSTALLED_NOTE = "installed-build.json";

/**
 * Installs the app's build on the simulator unless it's the one there now, as copying a large app takes a while. The
 * simulator puts each install in a folder of its own, so one it has installed or removed since is never mistaken for it.
 */
export async function installBuild(
  udid: string,
  { appPath, bundleId, builtAt }: AppBuild,
  folder: string,
): Promise<void> {
  const note = path.join(folder, INSTALLED_NOTE);
  const noteOf = (installedAt: string | undefined) =>
    JSON.stringify({ udid, appPath, bundleId, builtAt, installedAt });
  const installedAt = await simulator.installedPath(udid, bundleId);
  const noted = await readFile(note, "utf8").catch(() => undefined);
  if (installedAt !== undefined && noted === noteOf(installedAt)) return;
  await rm(note, { force: true });
  await simulator.install(udid, appPath);
  await writeFile(note, noteOf(await simulator.installedPath(udid, bundleId)));
}
