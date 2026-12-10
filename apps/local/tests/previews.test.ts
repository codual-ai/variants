import path from "node:path";
import type { Platform } from "@codual/variants-core";
import type { ScreenSummary } from "@codual/variants-runner";
import { describe, expect, it, vi } from "vitest";
import { tempDir, tempRepo } from "../../../packages/runner/tests/helpers/repo.js";
import { type PreviewJob, Previews, rendererFor } from "../src/server/previews.js";
import { variantCode } from "../src/server/variant-view.js";
import { fakeFacts, fakeRenderer } from "./helpers/fakes.js";

const SCREENS: Readonly<Record<ScreenSummary["framework"], ScreenSummary>> = {
  swiftui: {
    id: "swiftui:App/Home.swift#HomeView",
    name: "HomeView",
    file: "App/Home.swift",
    framework: "swiftui",
  },
  compose: { id: "compose:app/Home.kt#Home", name: "Home", file: "app/Home.kt", framework: "compose" },
  "react-native": {
    id: "react-native:src/Home.tsx#Home",
    name: "Home",
    file: "src/Home.tsx",
    framework: "react-native",
  },
};

/** The preview job for an app whose one screen is `screen`, read from a real commit. */
async function jobOf(screen: ScreenSummary, text = "// the screen\n", others = {}): Promise<PreviewJob> {
  const { repo, baseCommit } = await tempRepo({ [screen.file]: text, ...others });
  const facts = { ...fakeFacts(), filesFor: () => [{ file: screen.file, why: "declaration" as const }] };
  const code = await variantCode({ repo, facts, screen, factsCommit: baseCommit, commit: baseCommit });
  return code.job;
}

/**
 * Previews over fake renderers, with each platform's latest renderer and its jobs, and every platform in the order
 * its renderers were made. The first renderer made starts with `firstStart`, when given.
 */
async function fakePreviews(firstStart?: () => Promise<void>) {
  const made = new Map<Platform, ReturnType<typeof fakeRenderer>>();
  const created: Platform[] = [];
  const previews = new Previews(
    (platform) => {
      const fake = fakeRenderer();
      if (created.length === 0 && firstStart !== undefined)
        vi.mocked(fake.renderer.start).mockImplementationOnce(firstStart);
      made.set(platform, fake);
      created.push(platform);
      return fake.renderer;
    },
    path.join(await tempDir(), "previews"),
  );
  return { previews, made, created };
}

describe("previews by framework", () => {
  it("draws SwiftUI on iOS, Compose on Android and React Native with its own renderer", () => {
    expect(rendererFor("ios").platform).toBe("ios");
    expect(rendererFor("android").platform).toBe("android");
    expect(rendererFor("react-native").platform).toBe("react-native");
  });

  it("renders a SwiftUI screen's view, named as Designlane read it, from its own file", async () => {
    expect(await jobOf(SCREENS.swiftui)).toMatchObject({
      platform: "ios",
      entry: "App/Home.swift",
      component: "HomeView",
      files: { "App/Home.swift": "// the screen\n" },
      device: "iPhone 16",
    });
  });

  it("carries the app's files declaring the types a SwiftUI screen uses, so they aren't stubbed", async () => {
    const screen = "struct HomeView: View { var session: Session }\n";
    const session = "final class Session {}\n";
    const job = await jobOf(SCREENS.swiftui, screen, { "App/Session.swift": session, "App/Other.swift": "" });
    expect(job.files).toEqual({ "App/Home.swift": screen, "App/Session.swift": session });
  });

  it("renders a Compose screen's @Preview from its own file", async () => {
    expect(await jobOf(SCREENS.compose)).toMatchObject({
      platform: "android",
      entry: "app/Home.kt",
      component: "default",
      files: { "app/Home.kt": "// the screen\n" },
      device: "w411dp-h891dp-420dpi",
    });
  });

  it("renders a React Native screen through its entry module, as before", async () => {
    const job = await jobOf(SCREENS["react-native"]);
    expect(job).toMatchObject({
      platform: "react-native",
      entry: "variants-screen.tsx",
      device: "iPhone 16",
    });
    expect(Object.keys(job.files)).toEqual(["src/Home.tsx", "variants-screen.tsx"]);
  });

  it("carries real files found through a TypeScript path alias into React Native renders", async () => {
    const button = 'export { Button } from "./native-button";';
    const implementation = "export const Button = () => null;";
    const job = await jobOf(SCREENS["react-native"], 'import { Button } from "@/components/Button";', {
      "tsconfig.json":
        '{ // A React Native TypeScript config\n "compilerOptions": { "baseUrl": "app", "paths": { "@/*": ["src/*"], "#/*": ["../../outside/*"], }, }, }',
      "app/src/components/Button.tsx": button,
      "app/src/components/native-button.ios.tsx": implementation,
      "app/src/components/Unused.tsx": "export const Unused = true;",
    });

    const { previews, made } = await fakePreviews();
    try {
      expect(await previews.render(job)).toMatchObject({ ok: true });
      const rendered = made.get("react-native")?.jobs[0];
      expect(rendered?.aliases).toEqual({ "@/": "app/src/" });
      expect(rendered?.files).toMatchObject({
        "app/src/components/Button.tsx": button,
        "app/src/components/native-button.ios.tsx": implementation,
      });
      expect(rendered?.files).not.toHaveProperty(["app/src/components/Unused.tsx"]);
      const changed = await previews.render({ ...job, aliases: { "@/": "src/" } });
      expect(changed).toMatchObject({ ok: true });
      expect(made.get("react-native")?.jobs).toHaveLength(2);
    } finally {
      await previews.stop();
    }
  });

  it("reads a static Babel module-resolver alias without executing the config", async () => {
    const button = "export const Button = () => null;";
    const job = await jobOf(SCREENS["react-native"], 'import { Button } from "@/Button";', {
      "babel.config.js": `throw new Error("the preview must not execute this");
        module.exports = { plugins: [["module-resolver", { alias: { "@": "./ui" } }]] };`,
      "tsconfig.json": '{ "compilerOptions": { "paths": { "@/*": ["src/*"] } } }',
      "ui/Button.jsx": button,
    });
    expect(job.aliases).toEqual({ "@/": "ui/" });
    expect(job.files["ui/Button.jsx"]).toBe(button);
  });

  it("starts a platform's renderer on its first preview only, and stops every one it started", async () => {
    const { previews, made } = await fakePreviews();
    expect(made.size).toBe(0);
    const swiftui = await jobOf(SCREENS.swiftui);
    expect(await previews.render(swiftui)).toMatchObject({ ok: true });
    expect(await previews.render({ ...swiftui, files: { "App/Home.swift": "// next\n" } })).toMatchObject({
      ok: true,
    });
    expect([...made.keys()]).toEqual(["ios"]);
    expect(made.get("ios")?.renderer.start).toHaveBeenCalledTimes(1);
    expect(made.get("ios")?.jobs.map((job) => job.device)).toEqual(["iPhone 16", "iPhone 16"]);

    expect(await previews.render(await jobOf(SCREENS.compose))).toMatchObject({ ok: true });
    expect([...made.keys()]).toEqual(["ios", "android"]);
    await previews.stop();
    expect(made.get("ios")?.renderer.stop).toHaveBeenCalledTimes(1);
    expect(made.get("android")?.renderer.stop).toHaveBeenCalledTimes(1);
  });

  it("swaps SwiftUI and React Native on the simulators, stopping the other first", async () => {
    const { previews, made, created } = await fakePreviews();
    const swiftui = await jobOf(SCREENS.swiftui);
    await previews.render(swiftui);
    const firstSwiftUI = made.get("ios");
    expect(await previews.render(await jobOf(SCREENS["react-native"]))).toMatchObject({ ok: true });
    expect(firstSwiftUI?.renderer.stop).toHaveBeenCalledTimes(1);
    expect(await previews.render({ ...swiftui, files: { "App/Home.swift": "// next\n" } })).toMatchObject({
      ok: true,
    });
    expect(made.get("react-native")?.renderer.stop).toHaveBeenCalledTimes(1);
    expect(created).toEqual(["ios", "react-native", "ios"]);
  });

  it("forgets a renderer whose start failed, so the next preview starts a fresh one", async () => {
    const { previews, created } = await fakePreviews(async () => {
      throw new Error("Xcode isn't installed.");
    });
    const swiftui = await jobOf(SCREENS.swiftui);
    expect(await previews.render(swiftui)).toEqual({ ok: false, error: "Xcode isn't installed." });
    expect(await previews.render(swiftui)).toMatchObject({ ok: true });
    expect(created).toEqual(["ios", "ios"]);
  });

  it("keeps a newer renderer when a stopped one's start fails late", async () => {
    let fail = (_error: Error) => {};
    const { previews, created } = await fakePreviews(
      () => new Promise((_resolve, reject) => (fail = reject)),
    );
    const swiftui = await jobOf(SCREENS.swiftui);
    const first = previews.render(swiftui);
    await previews.stop();
    expect(await previews.render(swiftui)).toMatchObject({ ok: true });
    fail(new Error("Stopped."));
    expect(await first).toMatchObject({ ok: false });
    expect(await previews.render(swiftui)).toMatchObject({ ok: true });
    expect(created).toEqual(["ios", "ios"]);
  });

  it("draws the same code once, however often it is previewed", async () => {
    const { previews, made } = await fakePreviews();
    const swiftui = await jobOf(SCREENS.swiftui);
    const first = await previews.render(swiftui);
    expect(await previews.render({ ...swiftui, files: { ...swiftui.files } })).toEqual(first);
    expect(made.get("ios")?.jobs).toHaveLength(1);
  });

  it("draws the same code again when an asset changes, handing the renderer the asset's bytes", async () => {
    const { previews, made } = await fakePreviews();
    const card = "App/Assets.xcassets/2C.imageset/2C.png";
    const swiftui = await jobOf(SCREENS.swiftui, "// the screen\n", { [card]: "card" });
    expect(swiftui.assets.map((asset) => asset.path)).toEqual([card]);
    const first = await previews.render(swiftui);
    const [asset] = swiftui.assets;
    const changed = asset === undefined ? [] : [{ ...asset, modifiedMs: asset.modifiedMs + 1 }];
    expect(await previews.render({ ...swiftui, assets: changed })).not.toEqual(first);
    const sent = made.get("ios")?.jobs.map((job) => new TextDecoder().decode(job.assets?.[card]));
    expect(sent).toEqual(["card", "card"]);
  });

  it("reuses a kept picture without reading its assets", async () => {
    const { previews } = await fakePreviews();
    const card = "App/Assets.xcassets/2C.imageset/2C.png";
    const swiftui = await jobOf(SCREENS.swiftui, "// the screen\n", { [card]: "card" });
    const first = await previews.render(swiftui);
    await previews.stop();
    const unreadable = swiftui.assets.map((asset) => ({ ...asset, location: "/nowhere/2C.png" }));
    const later = new Previews(() => fakeRenderer().renderer, previews.dir);
    expect(await later.render({ ...swiftui, assets: unreadable })).toMatchObject({
      ok: true,
      file: first.ok && first.file,
    });
  });

  it("waits for the same code's preview while it is drawn, rather than drawing it again", async () => {
    const { previews, made } = await fakePreviews();
    const swiftui = await jobOf(SCREENS.swiftui);
    const [first, second] = await Promise.all([previews.render(swiftui), previews.render(swiftui)]);
    expect(second).toEqual(first);
    expect(made.get("ios")?.jobs).toHaveLength(1);
  });

  it("reuses a picture an earlier run kept, without starting a renderer", async () => {
    const { previews } = await fakePreviews();
    const swiftui = await jobOf(SCREENS.swiftui);
    const first = await previews.render(swiftui);
    await previews.stop();
    const createRenderer = vi.fn(() => fakeRenderer().renderer);
    const later = new Previews(createRenderer, previews.dir);
    expect(await later.render(swiftui)).toMatchObject({ ok: true, file: first.ok && first.file });
    expect(createRenderer).not.toHaveBeenCalled();
  });

  it("keeps the elements on a rendered screen with its picture, for a later run that reuses it", async () => {
    const deck = { rect: { x: 0.1, y: 0.4, width: 0.3, height: 0.2 }, label: "DECK", role: "text" as const };
    const dir = path.join(await tempDir(), "previews");
    const swiftui = await jobOf(SCREENS.swiftui);
    expect(await new Previews(() => fakeRenderer([deck]).renderer, dir).render(swiftui)).toMatchObject({
      elements: [deck],
    });
    const later = new Previews(() => fakeRenderer().renderer, dir);
    expect(await later.render(swiftui)).toMatchObject({ seconds: 0, elements: [deck] });
  });

  it("stops nothing when nothing was previewed", async () => {
    const { previews, made } = await fakePreviews();
    await previews.stop();
    expect(made.size).toBe(0);
  });
});
