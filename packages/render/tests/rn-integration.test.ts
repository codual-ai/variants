import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { defaultCacheDir } from "../src/cache.js";
import type { RenderResult } from "../src/job.js";
import { cleanReactNative } from "../src/rn/clean.js";
import { createReactNativeRenderer } from "../src/rn/renderer.js";
import { acmeHabitsJob } from "./helpers/acme-habits.js";

// Boots a real simulator, so it runs only on a Mac with Xcode, when asked for.
const ENABLED = process.env.VARIANCE_RN_INTEGRATION === "1";
const WARM_MEDIAN_BUDGET_MS = 3_000;
const WARM_SLOWEST_BUDGET_MS = 5_000;
const TEST_TIMEOUT_MS = 15 * 60_000;
const PNG_SIGNATURE = "89504e470d0a1a0a";

async function collect(results: AsyncIterable<RenderResult>) {
  const all: RenderResult[] = [];
  for await (const result of results) all.push(result);
  return all;
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

describe.skipIf(!ENABLED)("the React Native renderer on the iOS simulator", () => {
  it(
    "renders three variants of the sample paywall in the warm host within budget",
    async () => {
      // With VARIANCE_CACHE_DIR set, the warm harness and device there are reused and kept.
      const keepCache = process.env.VARIANCE_CACHE_DIR !== undefined;
      const cacheDir = keepCache ? defaultCacheDir() : await mkdtemp(path.join(tmpdir(), "variance-rn-"));
      const renderer = createReactNativeRenderer({ cacheDir, variantTimeoutMs: 15_000 });
      try {
        const started = performance.now();
        await renderer.start();
        const startMs = Math.round(performance.now() - started);

        const job = await acmeHabitsJob();
        const results = await collect(renderer.render(job));
        const timings = results.map((result) => ("durationMs" in result ? result.durationMs : Number.NaN));
        console.log(
          `start ${startMs} ms; variants ${JSON.stringify(Object.fromEntries(results.map((r, i) => [r.variantId, timings[i]])))}`,
        );

        expect(results.map((result) => result.variantId)).toEqual(["compact", "midnight", "wording"]);
        const pngs = results.map((result) => ("png" in result ? Buffer.from(result.png) : Buffer.alloc(0)));
        for (const png of pngs) expect(png.subarray(0, 8).toString("hex")).toBe(PNG_SIGNATURE);
        expect(new Set(pngs.map((png) => png.toString("base64"))).size).toBe(3);
        expect(median(timings)).toBeLessThan(WARM_MEDIAN_BUDGET_MS);
        expect(Math.max(...timings)).toBeLessThan(WARM_SLOWEST_BUDGET_MS);

        const screen = job.files["screens/Paywall.tsx"] ?? "";
        const broken = await collect(
          renderer.render({
            ...job,
            variants: [
              { id: "broken", files: { "screens/Paywall.tsx": screen.replace("return (", "return ((") } },
              { id: "fixed", files: {} },
            ],
          }),
        );
        expect(broken[0]).toMatchObject({
          variantId: "broken",
          error: expect.stringMatching(/^SyntaxError: screens\/Paywall\.tsx/),
        });
        expect(broken[1]).toMatchObject({ variantId: "fixed", png: expect.any(Uint8Array) });
      } finally {
        await renderer.stop();
        if (!keepCache) {
          await cleanReactNative(cacheDir);
          await rm(cacheDir, { recursive: true, force: true });
        }
      }
    },
    TEST_TIMEOUT_MS,
  );
});
