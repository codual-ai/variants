import { rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Platform } from "@codual/variants-core";
import type { AppFacts, FileChanges, ScreenSummary } from "@codual/variants-runner";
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

/**
 * The preview job for an app whose one screen is `screen`, read from a real commit, with `uncommitted` edits in its
 * folder; null deletes a file.
 */
async function jobOf(
  screen: ScreenSummary,
  text = "// the screen\n",
  others = {},
  drafted: FileChanges = new Map(),
  uncommitted: FileChanges = new Map(),
): Promise<PreviewJob> {
  const { repo, baseCommit } = await tempRepo({ [screen.file]: text, ...others });
  for (const [rel, edited] of uncommitted)
    await (edited === null ? rm(path.join(repo, rel)) : writeFile(path.join(repo, rel), edited));
  const facts: AppFacts = {
    ...fakeFacts(),
    filesFor: () => [{ file: screen.file, why: "declaration" }],
    withChanges: async () => facts,
  };
  const code = await variantCode({
    repo,
    facts,
    screen,
    factsCommit: baseCommit,
    commit: baseCommit,
    rootCommit: baseCommit,
    appRevision: screen.framework === "swiftui" ? "now" : null,
    drafted,
  });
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

  it("carries the app's files declaring the types a SwiftUI screen uses", async () => {
    const screen = "struct HomeView: View { var session: Session }\n";
    const session = "final class Session {}\n";
    const job = await jobOf(SCREENS.swiftui, screen, { "App/Session.swift": session, "App/Other.swift": "" });
    expect(job.files).toEqual({ "App/Home.swift": screen, "App/Session.swift": session });
  });

  it("carries a variant's new helper files that the screen uses, with or without a type in them", async () => {
    const screen = "struct HomeView: View { var body: some View { Text(title()).tint(Color.leaf) } }\n";
    const helpers: FileChanges = new Map([
      ["App/Name.swift", 'func appName() -> String { "Home" }\n'],
      ["App/Title.swift", "func title() -> String { appName() }\n"],
      ["App/Leaf.swift", "extension Color { static let leaf = Color.green }\n"],
      ["App/Unused.swift", "func unused() {}\n"],
      ["App/Notes.md", "title\n"],
    ]);
    const job = await jobOf(SCREENS.swiftui, screen, {}, helpers);
    expect(Object.keys(job.files).sort()).toEqual([
      "App/Home.swift",
      "App/Leaf.swift",
      "App/Name.swift",
      "App/Title.swift",
    ]);
  });

  it("takes what a variant didn't change from the app as it is now, and what it changed from the variant", async () => {
    const screen = "struct HomeView: View { var session: Session; var card: Card; var badge: Badge }\n";
    const others = {
      "App/Session.swift": "final class Session {}\n",
      "App/Card.swift": "struct Card {}\n",
      "App/Badge.swift": "struct Badge {}\n",
    };
    const drafted: FileChanges = new Map([["App/Card.swift", "struct Card { var isNew = true }\n"]]);
    const uncommitted: FileChanges = new Map([
      ["App/Session.swift", "final class Session { var user = 1 }\n"],
      ["App/Card.swift", "struct Card { var isEdited = true }\n"],
      ["App/Badge.swift", null],
    ]);
    const job = await jobOf(SCREENS.swiftui, screen, others, drafted, uncommitted);
    expect(job.files).toEqual({
      "App/Home.swift": screen,
      "App/Session.swift": "final class Session { var user = 1 }\n",
      "App/Card.swift": "struct Card { var isNew = true }\n",
      "App/Badge.swift": "struct Badge {}\n",
    });
  });

  it("carries the files that the user's uncommitted edits make the screen need", async () => {
    const edited = "struct HomeView: View { var session: Session }\n";
    const session = "final class Session {}\n";
    const uncommitted: FileChanges = new Map([["App/Home.swift", edited]]);
    const others = { "App/Session.swift": session };
    const job = await jobOf(SCREENS.swiftui, "struct HomeView: View {}\n", others, new Map(), uncommitted);
    expect(job.files).toEqual({ "App/Home.swift": edited, "App/Session.swift": session });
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

  it("draws the same code again once the app's files change, an image say", async () => {
    const { previews, made } = await fakePreviews();
    const swiftui = await jobOf(SCREENS.swiftui);
    const { app } = swiftui;
    if (app === undefined) throw new Error("A SwiftUI job names its app.");
    const first = await previews.render(swiftui);
    expect(await previews.render({ ...swiftui, app: { ...app, revision: "later" } })).not.toEqual(first);
    expect(made.get("ios")?.jobs.map((job) => job.app?.root)).toEqual([app.root, app.root]);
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
