import { fileURLToPath } from "node:url";
import type { RenderJobInput } from "../../src/job.js";
import { readFolder, readVariants } from "../../src/read-folder.js";

/** The sample "Acme Habits" paywall: a screen, its design-system files and three variants. */
export const ACME_HABITS_FOLDER = fileURLToPath(new URL("../fixtures/acme-habits-paywall/", import.meta.url));

export async function acmeHabitsJob(): Promise<RenderJobInput> {
  const screen = await readFolder(`${ACME_HABITS_FOLDER}screen`);
  const variants = await readVariants(`${ACME_HABITS_FOLDER}variants`);
  return {
    entry: "screens/Paywall.tsx",
    files: screen.files,
    aliases: { "@/": "" },
    variants: variants.map(({ id, files }) => ({ id, files })),
    device: "iPhone 16",
    appearance: "light",
  };
}
