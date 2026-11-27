import { readFile, realpath } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { type ComposeRendererOptions, createComposeRenderer } from "../src/compose/renderer.js";
import type { RenderJobInput, RenderResult } from "../src/job.js";
import { fakeAndroidSdk, fakeGradle } from "./helpers/fake-gradle.js";
import { tempDir } from "./helpers/temp.js";

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

const SCREEN = `package com.example.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.tooling.preview.Preview
import com.example.R

@Composable
fun Paywall() {
    Title(R.string.start_trial)
}

@Preview
@Composable
private fun PaywallPreview() {
    Paywall()
}
`;

const job = (variants: RenderJobInput["variants"]): RenderJobInput => ({
  entry: "ui/Paywall.kt",
  files: { "ui/Paywall.kt": SCREEN },
  variants,
  device: "w411dp-h891dp-420dpi",
  appearance: "dark",
});

const screenWith = (marker: string) => ({ "ui/Paywall.kt": `${SCREEN}// ${marker}\n` });

async function collect(results: AsyncIterable<RenderResult>) {
  const all: RenderResult[] = [];
  for await (const result of results) all.push(result);
  return all;
}

async function startedRenderer(options: ComposeRendererOptions = {}) {
  await fakeAndroidSdk();
  const gradle = await fakeGradle();
  const cacheDir = await tempDir();
  const renderer = createComposeRenderer({
    cacheDir,
    gradle: gradle.executable,
    renderTimeoutMs: 5_000,
    ...options,
  });
  await renderer.start();
  return { renderer, gradle, root: await realpath(path.join(cacheDir, "harness", "compose")) };
}

describe("the Compose renderer", () => {
  it("warms up, then compiles a job's variants in one build and renders each in the one warm JVM", async () => {
    const { renderer, gradle, root } = await startedRenderer();
    try {
      const results = await collect(
        renderer.render(
          job([
            { id: "base", files: {} },
            { id: "second", files: screenWith("x") },
          ]),
        ),
      );
      expect(results.map((result) => [result.variantId, "png" in result])).toEqual([
        ["base", true],
        ["second", true],
      ]);
      const builds = (await gradle.calls()).map((call) => call.args.filter((arg) => arg.startsWith(":")));
      expect(builds).toEqual([
        [":variant0:variantsClasses", ":server:variantsServer"],
        [":variant0:variantsClasses", ":variant1:variantsClasses", ":server:variantsServer"],
      ]);
      expect((await gradle.calls())[0]?.home).toBe(path.join(root, "gradle-home"));
      // The job's R class changes the server's resources, so the JVM restarts once with them.
      expect((await gradle.jvm()).filter((line) => line === "start")).toHaveLength(2);
      expect((await gradle.jvm()).at(-1)).toMatch(/^render second-\S+ w411dp-h891dp-night-420dpi$/);
      expect(await readFile(path.join(root, "modules.txt"), "utf8")).toBe(
        "variant0\nvariant1\nresources0\nserver\n",
      );
      expect(
        await readFile(path.join(root, "resources0/src/main/res/values/placeholders.xml"), "utf8"),
      ).toContain('<string name="start_trial">Start trial</string>');
      const entry = await readFile(path.join(root, "variant0/src/main/kotlin/variants/Entry.kt"), "utf8");
      expect(entry).toContain("`com`.`example`.`ui`.`PaywallPreview`()");
      const screen = await readFile(path.join(root, "variant0/src/main/kotlin/screen/ui/Paywall.kt"), "utf8");
      expect(screen).toContain("internal fun PaywallPreview()");
    } finally {
      await renderer.stop();
    }
  });

  it("keeps the same JVM while the resources stay the same", async () => {
    const { renderer, gradle } = await startedRenderer();
    try {
      await collect(renderer.render(job([{ id: "a", files: {} }])));
      await collect(renderer.render(job([{ id: "b", files: screenWith("y") }])));
      expect((await gradle.jvm()).filter((line) => line === "start")).toHaveLength(2);
    } finally {
      await renderer.stop();
    }
  });

  it("reports compile errors and render failures by the job's paths, and still renders the rest", async () => {
    const { renderer } = await startedRenderer();
    try {
      const results = await collect(
        renderer.render(
          job([
            { id: "typo", files: screenWith("FAILS_TO_COMPILE") },
            { id: "throws", files: screenWith("THROWS") },
            { id: "stale", files: screenWith("STALE") },
            { id: "fine", files: {} },
          ]),
        ),
      );
      expect(results[0]).toEqual({
        variantId: "typo",
        error: "ui/Paywall.kt:3:5 Unresolved reference 'FAILS_TO_COMPILE'.",
      });
      expect(results[1]).toEqual({ variantId: "throws", error: "java.lang.IllegalStateException: boom" });
      expect(results[2]).toEqual({ variantId: "stale", error: "The render JVM didn't report this render." });
      expect(results[3]).toMatchObject({ variantId: "fine", png: expect.any(Uint8Array) });
    } finally {
      await renderer.stop();
    }
  });

  it("restarts a JVM that died once, and reports a second death clearly", async () => {
    const { renderer, gradle } = await startedRenderer();
    try {
      const results = await collect(
        renderer.render(
          job([
            { id: "once", files: screenWith("DIES_ONCE") },
            { id: "twice", files: screenWith("DIES") },
            { id: "after", files: {} },
          ]),
        ),
      );
      expect(results[0]).toMatchObject({ variantId: "once", png: expect.any(Uint8Array) });
      expect(results[1]).toEqual({
        variantId: "twice",
        error: "The render JVM stopped twice. java.lang.OutOfMemoryError: boom",
      });
      expect(results[2]).toMatchObject({ variantId: "after", png: expect.any(Uint8Array) });
      // Warm-up; the job's resources; "once" dies and restarts; "twice" kills that one, restarts and dies
      // again; "after" starts a fresh one.
      expect((await gradle.jvm()).filter((line) => line === "start")).toHaveLength(5);
    } finally {
      await renderer.stop();
    }
  });

  it("gives up on a render or a build that doesn't finish in time", async () => {
    const { renderer } = await startedRenderer({ renderTimeoutMs: 300, buildTimeoutMs: 500 });
    try {
      const [render] = await collect(renderer.render(job([{ id: "slow", files: screenWith("HANGS") }])));
      expect(render).toEqual({ variantId: "slow", error: "It didn't render within 0.3 s." });
      const [build] = await collect(
        renderer.render(job([{ id: "stuck", files: screenWith("HANGS_COMPILING") }])),
      );
      expect(build).toMatchObject({
        variantId: "stuck",
        error: expect.stringContaining("didn't finish within 0.5 s"),
      });
    } finally {
      await renderer.stop();
    }
  });

  it("doesn't start another JVM when stopped in the middle of a render", async () => {
    const { renderer, gradle } = await startedRenderer();
    const rendering = collect(renderer.render(job([{ id: "slow", files: screenWith("HANGS") }])));
    while (!(await gradle.jvm()).some((line) => line.startsWith("render slow-"))) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    const starts = (await gradle.jvm()).filter((line) => line === "start").length;
    await renderer.stop();
    expect(await rendering).toEqual([{ variantId: "slow", error: "The renderer was stopped." }]);
    expect((await gradle.jvm()).filter((line) => line === "start")).toHaveLength(starts);
  });

  it("fails a variant that imports what can't be stubbed without building it", async () => {
    const { renderer, gradle } = await startedRenderer();
    try {
      const unstubbable = SCREEN.replace(
        "import com.example.R",
        "import com.example.R\nimport com.example.track",
      );
      const results = await collect(
        renderer.render(
          job([
            {
              id: "missing",
              files: { "ui/Paywall.kt": unstubbable.replace("Title(", "track()\n    Title(") },
            },
            { id: "fine", files: {} },
          ]),
        ),
      );
      expect(results[0]).toMatchObject({
        variantId: "missing",
        error: expect.stringContaining("com.example.track"),
      });
      expect(results[1]).toMatchObject({ variantId: "fine", png: expect.any(Uint8Array) });
      expect((await gradle.calls()).at(-1)?.args).not.toContain(":variant0:variantsClasses");
    } finally {
      await renderer.stop();
    }
  });

  it("picks the composable to render: the named one, the only @Preview, or the one named after the file", async () => {
    const { renderer } = await startedRenderer();
    const twoPreviews = `${SCREEN}\n@Preview\n@Composable\nfun OtherPreview() {}\n`;
    try {
      const [named] = await collect(
        renderer.render({ ...job([{ id: "a", files: {} }]), component: "Missing" }),
      );
      expect(named).toEqual({ variantId: "a", error: "ui/Paywall.kt has no function named Missing." });
      const [byFile] = await collect(
        renderer.render(job([{ id: "b", files: { "ui/Paywall.kt": twoPreviews } }])),
      );
      expect(byFile).toMatchObject({ variantId: "b", png: expect.any(Uint8Array) });
      const ambiguous = twoPreviews.replaceAll("PaywallPreview", "FirstPreview");
      const [unclear] = await collect(
        renderer.render(job([{ id: "c", files: { "ui/Paywall.kt": ambiguous } }])),
      );
      expect(unclear).toMatchObject({
        variantId: "c",
        error: expect.stringMatching(/has 2 @Preview composables/),
      });
      const none = SCREEN.replace("@Preview\n", "");
      const [missing] = await collect(renderer.render(job([{ id: "d", files: { "ui/Paywall.kt": none } }])));
      expect(missing).toMatchObject({
        variantId: "d",
        error: expect.stringMatching(/has no @Preview composable/),
      });
    } finally {
      await renderer.stop();
    }
  });

  it("refuses a device or component name it can't use before building anything", async () => {
    const { renderer } = await startedRenderer();
    try {
      expect(() => renderer.render({ ...job([{ id: "a", files: {} }]), device: "iPhone 16" })).toThrow(
        /qualifiers/,
      );
    } finally {
      await renderer.stop();
    }
  });

  it("stops only its own JVM and the harness's own Gradle daemon", async () => {
    const { renderer, gradle, root } = await startedRenderer();
    await renderer.stop();
    const last = (await gradle.calls()).at(-1);
    expect(last?.args).toContain("--stop");
    expect(last?.home).toBe(path.join(root, "gradle-home"));
  });

  it("explains a missing Android SDK", async () => {
    process.env.ANDROID_HOME = await tempDir();
    const renderer = createComposeRenderer({
      cacheDir: await tempDir(),
      gradle: (await fakeGradle()).executable,
    });
    await expect(renderer.start()).rejects.toThrow(/Android SDK with the android-36 platform/);
  });
});
