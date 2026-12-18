import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cleanIos } from "../src/clean.js";
import type { RenderResult } from "../src/job.js";
import { createSwiftUIRenderer } from "../src/swiftui/renderer.js";

// Builds with Xcode and boots a real simulator, so it runs only on a Mac with Xcode, when asked for.
const ENABLED = process.env.VARIANTS_SWIFTUI_INTEGRATION === "1";
const TEST_TIMEOUT_MS = 20 * 60_000;

async function collect(results: AsyncIterable<RenderResult>): Promise<RenderResult[]> {
  const all: RenderResult[] = [];
  for await (const result of results) all.push(result);
  return all;
}

describe.skipIf(!ENABLED)("the SwiftUI renderer on the iOS simulator", () => {
  it(
    "draws variants inside the app, and goes on after one that does not compile and one that crashes it",
    async () => {
      const scratch = await mkdtemp(path.join(tmpdir(), "variants-in-app-"));
      const cacheDir = path.join(scratch, "cache");
      const root = path.join(scratch, "app");
      await cp(new URL("./fixtures/in-app", import.meta.url), root, { recursive: true });
      const entry = "Garden/PlantsScreen.swift";
      const screen = await readFile(path.join(root, entry), "utf8");
      const body = "VStack(spacing: 16)";
      const renderer = createSwiftUIRenderer({ cacheDir });
      try {
        await renderer.start();
        const job = {
          entry,
          files: { [entry]: screen },
          app: { root, revision: "1" },
          device: "iPhone 16",
          appearance: "light" as const,
        };
        const results = await collect(
          renderer.render({
            ...job,
            variants: [
              { id: "now", files: {} },
              { id: "row", files: { [entry]: screen.replace(body, "HStack(spacing: 16)") } },
              { id: "broken", files: { [entry]: screen.replace(body, "VStack((") } },
              { id: "crash", files: { [entry]: screen.replace("store.plants,", "[store.plants[9]],") } },
              { id: "after", files: { [entry]: screen.replace(body, "VStack(spacing: 40)") } },
            ],
          }),
        );
        const [now, row, broken, crash, after] = results;
        for (const drawn of [now, row, after])
          expect(drawn).toMatchObject({
            png: expect.any(Uint8Array),
            elements: expect.arrayContaining([expect.objectContaining({ label: "Ivy needs water" })]),
          });
        expect(broken).toMatchObject({
          error: expect.stringMatching(/^Garden\/PlantsScreen\.swift:\d+:\d+: /),
        });
        expect(crash).toMatchObject({ error: expect.stringMatching(/^The app crashed/) });
      } finally {
        await renderer.stop();
        await cleanIos(cacheDir);
        await rm(scratch, { recursive: true, force: true });
      }
    },
    TEST_TIMEOUT_MS,
  );
});
