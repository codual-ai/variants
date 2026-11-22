import { fileURLToPath } from "node:url";
import type { RenderJobInput } from "../../src/job.js";
import { readFolder, readVariants } from "../../src/read-folder.js";

/** The sample "Acme Habits" paywall in Jetpack Compose: a screen, its theme and card, and three variants. */
const FOLDER = fileURLToPath(new URL("../fixtures/acme-habits-paywall-compose/", import.meta.url));

export async function acmeHabitsComposeJob(): Promise<RenderJobInput> {
  const screen = await readFolder(`${FOLDER}screen`);
  const variants = await readVariants(`${FOLDER}variants`);
  return {
    entry: "ui/paywall/PaywallScreen.kt",
    files: screen.files,
    variants: variants.map(({ id, files }) => ({ id, files })),
    device: "w411dp-h891dp-420dpi",
    appearance: "light",
  };
}
