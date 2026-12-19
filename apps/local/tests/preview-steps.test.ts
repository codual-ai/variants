import { writeFile } from "node:fs/promises";
import path from "node:path";
import type { Renderer, RenderStep } from "@codual/variants-render";
import { describe, expect, it } from "vitest";
import { tempDir } from "../../../packages/runner/tests/helpers/repo.js";
import { type PreviewJob, Previews } from "../src/server/previews.js";
import { StepTimes } from "../src/server/step-times.js";
import { fakeRenderer } from "./helpers/fakes.js";

const JOB: PreviewJob = {
  screen: "ios:Paywall.swift#Paywall",
  component: "Paywall",
  device: "iPhone 16",
  platform: "ios",
  entry: "Paywall.swift",
  files: { "Paywall.swift": "struct Paywall {}" },
};

/** Previews whose renderer goes through `steps`, noting what `Previews` says at each, then ends as `ending` does. */
async function stepping(steps: readonly RenderStep[], ending: "drawn" | "failed") {
  const dir = path.join(await tempDir(), "previews");
  const said: unknown[] = [];
  const previews: Previews = new Previews((_platform, hooks) => {
    const { renderer } = fakeRenderer();
    const stepped: Renderer = {
      ...renderer,
      async *render(job) {
        for (const step of steps) {
          hooks.onStep(step);
          said.push(previews.step("ios")?.name);
        }
        if (ending === "drawn") yield* renderer.render(job);
        else yield { variantId: "original", error: "error: no" };
      },
    };
    return stepped;
  }, dir);
  return { previews, dir, said };
}

describe("the steps of a preview", () => {
  it("says the step it's at, none once it's drawn, and how long each took for the next time", async () => {
    const { previews, dir, said } = await stepping(
      ["preparing", "building", "preparing", "opening", "drawing"],
      "drawn",
    );
    await previews.render(JOB);
    expect(said).toEqual(["preparing", "building", "preparing", "opening", "drawing"]);
    expect(previews.step("ios")).toBeUndefined();
    const kept = new StepTimes(path.join(dir, "step-times.json"));
    expect(kept.expected("building")).toBeLessThan(1_000);
    expect(kept.expected("drawing")).toBeLessThan(1_000);
  });

  it("doesn't go by how long a step that failed took", async () => {
    const { previews } = await stepping(["building"], "failed");
    await previews.render(JOB);
    expect(previews.step("ios")).toBeUndefined();
    expect(previews.times.expected("building")).toBeUndefined();
  });

  it("no longer waits for the simulators once the renderer is at a step", async () => {
    const blocked: boolean[] = [];
    const previews: Previews = new Previews(
      (_platform, hooks) => ({
        ...fakeRenderer().renderer,
        start: async () => {
          hooks.onLockWait();
          blocked.push(previews.isBlocked("ios"));
          hooks.onStep("starting");
          blocked.push(previews.isBlocked("ios"));
        },
      }),
      await tempDir(),
    );
    await previews.render(JOB);
    expect(blocked).toEqual([true, false]);
  });

  it("doesn't go by how long preparing took before a build interrupted it", async () => {
    const { previews } = await stepping(["preparing", "building"], "drawn");
    await previews.render(JOB);
    expect(previews.times.expected("preparing")).toBe(5_000);
  });

  it("keeps the app's build time when the design itself doesn't compile", async () => {
    const { previews } = await stepping(["building", "preparing"], "failed");
    await previews.render(JOB);
    expect(previews.times.expected("building")).toBeLessThan(1_000);
  });

  it("goes by what a step usually takes when it has no times, or can't read them", async () => {
    const file = path.join(await tempDir(), "step-times.json");
    await writeFile(file, "{broken");
    expect(new StepTimes(file).expected("opening")).toBe(15_000);
    expect(new StepTimes(file).expected("building")).toBeUndefined();
  });
});
