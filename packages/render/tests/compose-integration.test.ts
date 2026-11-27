import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { defaultCacheDir } from "../src/cache.js";
import { cleanCompose } from "../src/compose/clean.js";
import { createComposeRenderer } from "../src/compose/renderer.js";
import type { RenderJobInput, RenderResult } from "../src/job.js";
import { acmeHabitsComposeJob } from "./helpers/acme-habits-compose.js";

// Runs Gradle, Robolectric and a JDK for real, and downloads about 1.5 GB the first time, so only when asked.
const ENABLED = process.env.VARIANTS_COMPOSE_INTEGRATION === "1";
const WARM_THREE_BUDGET_MS = 20_000;
const TEST_TIMEOUT_MS = 40 * 60_000;
const PNG_SIGNATURE = "89504e470d0a1a0a";
const SCREEN = "ui/paywall/PaywallScreen.kt";
// A screen that counts how often its code has run: a variant that reused another's classes would show 2.
const COUNTER = `package com.example.counter

import androidx.compose.material3.Text
import androidx.compose.runtime.Composable

object Seen {
    var times = 0
}

@Composable
fun Counter() {
    Seen.times += 1
    Text("Seen \${Seen.times} time(s)")
}
`;

async function timed(results: AsyncIterable<RenderResult>) {
  const started = performance.now();
  const all: RenderResult[] = [];
  for await (const result of results) all.push(result);
  return { all, ms: Math.round(performance.now() - started) };
}

const pngOf = (result: RenderResult | undefined) =>
  result !== undefined && "png" in result ? Buffer.from(result.png) : Buffer.alloc(0);

/** The time each render took inside the render JVM, from its log. */
async function jvmTimes(cacheDir: string): Promise<number[]> {
  const log = await readFile(path.join(cacheDir, "harness", "compose", "server", "server.log"), "utf8");
  return [...log.matchAll(/^render \S+ took (\d+) ms$/gm)].map(([, ms]) => Number(ms));
}

/** The sample job with each variant's screen label changed, so every module recompiles. */
function edited(job: RenderJobInput, label: string): RenderJobInput {
  return {
    ...job,
    variants: job.variants.map((variant) => ({
      ...variant,
      files: {
        ...variant.files,
        [SCREEN]: (variant.files[SCREEN] ?? job.files[SCREEN] ?? "").replace(
          '"Close"',
          JSON.stringify(label),
        ),
      },
    })),
  };
}

describe.skipIf(!ENABLED)("the Compose renderer on the JVM", () => {
  it(
    "renders three variants twice in the warm render JVM, each in its own class loader",
    async () => {
      // With VARIANTS_CACHE_DIR set, the harness and its downloads there are reused and kept.
      const keepCache = process.env.VARIANTS_CACHE_DIR !== undefined;
      const cacheDir = keepCache
        ? defaultCacheDir()
        : await mkdtemp(path.join(tmpdir(), "variance-compose-"));
      const renderer = createComposeRenderer({ cacheDir });
      try {
        const started = performance.now();
        await renderer.start();
        const startMs = Math.round(performance.now() - started);

        const job = await acmeHabitsComposeJob();
        const first = await timed(renderer.render(job));
        const second = await timed(renderer.render(edited(job, "Not now")));
        const counter: RenderJobInput = {
          entry: "Counter.kt",
          component: "Counter",
          files: { "Counter.kt": COUNTER },
          variants: [
            { id: "a", files: {} },
            { id: "b", files: {} },
          ],
          device: job.device,
          appearance: "light",
        };
        const counted = await timed(renderer.render(counter));
        const broken = await timed(
          renderer.render({
            ...job,
            variants: [
              {
                id: "broken",
                files: { [SCREEN]: (job.files[SCREEN] ?? "").replace('"Close"', "closeLabel") },
              },
              { id: "fixed", files: {} },
            ],
          }),
        );
        console.log(
          `start ${startMs} ms; first 3 variants ${first.ms} ms; warm 3 variants ${second.ms} ms; ` +
            `render JVM per render (ms) ${JSON.stringify(await jvmTimes(cacheDir))}`,
        );

        for (const run of [first, second]) {
          expect(run.all.map((result) => result.variantId)).toEqual(["compact", "midnight", "wording"]);
          const pngs = run.all.map(pngOf);
          for (const png of pngs) expect(png.subarray(0, 8).toString("hex")).toBe(PNG_SIGNATURE);
          expect(new Set(pngs.map((png) => png.toString("base64"))).size).toBe(3);
        }
        expect(pngOf(second.all[0]).equals(pngOf(first.all[0]))).toBe(false);
        expect(second.ms).toBeLessThan(WARM_THREE_BUDGET_MS);
        const [a, b] = counted.all.map(pngOf);
        expect(a?.length).toBeGreaterThan(0);
        expect(a?.equals(b ?? Buffer.alloc(0))).toBe(true);
        expect(broken.all[0]).toMatchObject({
          variantId: "broken",
          error: expect.stringMatching(
            /^ui\/paywall\/PaywallScreen\.kt:\d+:\d+ Unresolved reference 'closeLabel'/,
          ),
        });
        expect(broken.all[1]).toMatchObject({ variantId: "fixed", png: expect.any(Uint8Array) });
      } finally {
        await renderer.stop();
        if (!keepCache) {
          await cleanCompose(cacheDir);
          await rm(cacheDir, { recursive: true, force: true });
        }
      }
    },
    TEST_TIMEOUT_MS,
  );
});
