import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { defaultCacheDir } from "../src/cache.js";
import { cleanIos } from "../src/clean.js";
import type { RenderJobInput, RenderResult } from "../src/job.js";
import { createSwiftUIRenderer } from "../src/swiftui/renderer.js";
import { acmeHabitsSwiftUIJob } from "./helpers/acme-habits.js";

// Builds with Xcode and boots a real simulator, so it runs only on a Mac with Xcode, when asked for.
const ENABLED = process.env.VARIANTS_SWIFTUI_INTEGRATION === "1";
const WARM_ONE_BUDGET_MS = 15_000;
const WARM_THREE_BUDGET_MS = 30_000;
const TEST_TIMEOUT_MS = 20 * 60_000;
const PNG_SIGNATURE = "89504e470d0a1a0a";

async function timed(results: AsyncIterable<RenderResult>) {
  const started = performance.now();
  const all: RenderResult[] = [];
  const at: number[] = [];
  for await (const result of results) {
    all.push(result);
    at.push(Math.round(performance.now() - started));
  }
  return { all, firstMs: at[0] ?? 0, allMs: at.at(-1) ?? 0 };
}

/** The job with one more line of padding in each variant, so every variant really changes. */
function edited(job: RenderJobInput, round: number): RenderJobInput {
  const screen = job.files["Screens/Paywall.swift"] ?? "";
  return {
    ...job,
    variants: job.variants.map((variant) => ({
      id: variant.id,
      files: {
        ...variant.files,
        "Screens/Paywall.swift": (variant.files["Screens/Paywall.swift"] ?? screen).replace(
          ".background(Tokens.background)",
          `.padding(.top, ${round})\n        .background(Tokens.background)`,
        ),
      },
    })),
  };
}

describe.skipIf(!ENABLED)("the SwiftUI renderer on the iOS simulator", () => {
  it(
    "renders the sample paywall's variants in the warm host, and reports a broken variant as its error",
    async () => {
      // With VARIANTS_CACHE_DIR set, the warm harness and device there are reused and kept.
      const keepCache = process.env.VARIANTS_CACHE_DIR !== undefined;
      const cacheDir = keepCache
        ? defaultCacheDir()
        : await mkdtemp(path.join(tmpdir(), "variants-swiftui-"));
      const renderer = createSwiftUIRenderer({ cacheDir });
      try {
        const started = performance.now();
        await renderer.start();
        const startMs = Math.round(performance.now() - started);

        const job = await acmeHabitsSwiftUIJob();
        const cold = await timed(renderer.render(job));
        expect(cold.all.map((result) => result.variantId)).toEqual(["compact", "midnight", "wording"]);
        const pngs = cold.all.map((result) => ("png" in result ? Buffer.from(result.png) : Buffer.alloc(0)));
        for (const png of pngs) expect(png.subarray(0, 8).toString("hex")).toBe(PNG_SIGNATURE);
        expect(new Set(pngs.map((png) => png.toString("base64"))).size).toBe(3);

        const one = await timed(
          renderer.render({ ...edited(job, 1), variants: edited(job, 1).variants.slice(0, 1) }),
        );
        const three = await timed(renderer.render(edited(job, 2)));
        for (const result of [...one.all, ...three.all]) expect(result).toHaveProperty("png");
        console.log(
          `start ${startMs} ms; first job (3 variants) first ${cold.firstMs} ms, all ${cold.allMs} ms; ` +
            `warm 1 variant ${one.allMs} ms; warm 3 variants first ${three.firstMs} ms, all ${three.allMs} ms`,
        );
        expect(one.allMs).toBeLessThan(WARM_ONE_BUDGET_MS);
        expect(three.allMs).toBeLessThan(WARM_THREE_BUDGET_MS);

        const screen = job.files["Screens/Paywall.swift"] ?? "";
        const broken = await timed(
          renderer.render({
            ...job,
            variants: [
              { id: "broken", files: { "Screens/Paywall.swift": screen.replace("VStack(", "VStack((") } },
              { id: "fixed", files: {} },
            ],
          }),
        );
        expect(broken.all[0]).toMatchObject({
          variantId: "broken",
          error: expect.stringMatching(/^Screens\/Paywall\.swift:\d+:\d+: /),
        });
        expect(broken.all[1]).toMatchObject({ variantId: "fixed", png: expect.any(Uint8Array) });
      } finally {
        await renderer.stop();
        if (!keepCache) {
          await cleanIos(cacheDir);
          await rm(cacheDir, { recursive: true, force: true });
        }
      }
    },
    TEST_TIMEOUT_MS,
  );
});
