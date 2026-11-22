import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseJob } from "../src/job.js";
import { buildEmptyHost, buildJob } from "../src/swiftui/build-job.js";
import { packageFiles, viewName } from "../src/swiftui/generated.js";
import { parseBuildErrors } from "../src/swiftui/xcodebuild.js";
import { acmeHabitsSwiftUIJob } from "./helpers/acme-habits.js";
import { fakeXcodebuild } from "./helpers/fake-xcodebuild.js";
import { tempDir } from "./helpers/temp.js";

const signal = new AbortController().signal;
const noStubs = () => ({ types: new Set<string>(), modules: new Set<string>() });
const read = (root: string, rel: string) => readFile(path.join(root, "Variants", rel), "utf8");

describe("the SwiftUI package", () => {
  it("compiles each variant as its own module and lists them for the host by id", () => {
    const files = packageFiles(
      [
        {
          id: "compact",
          files: new Map([["Screens/Paywall.swift", "struct Paywall {}"]]),
          stubTypes: new Set(),
        },
        { id: "midnight", files: new Map(), stubTypes: new Set(["StreakBadge"]) },
      ],
      new Set(["PaymentsKit"]),
      "Paywall",
    );
    expect(files.get("Package.swift")).toContain(
      '.target(name: "VarianceScreens", dependencies: ["VarianceVariant0", "VarianceVariant1"])',
    );
    expect(files.get("Package.swift")).toContain('.target(name: "PaymentsKit", path: "Stubs/PaymentsKit")');
    expect(files.get("Sources/VarianceScreens/Screens.swift")).toContain(
      'case "midnight": VarianceVariant1.varianceScreen()',
    );
    expect(files.get("Sources/VarianceVariant0/Screens/Paywall.swift")).toBe("struct Paywall {}");
    expect(files.get("Sources/VarianceVariant0/VarianceEntry.swift")).toContain("AnyView(Paywall())");
    expect(files.has("Sources/VarianceVariant0/VarianceStubs.swift")).toBe(false);
    expect(files.get("Sources/VarianceVariant1/VarianceStubs.swift")).toContain("struct StreakBadge: View");
  });

  it("renders the view named after the entry file unless a component is given", () => {
    expect(viewName("Screens/Paywall.swift", "default")).toBe("Paywall");
    expect(viewName("Screens/Paywall.swift", "PaywallScreen")).toBe("PaywallScreen");
    expect(() => viewName("Screens/paywall-v2.swift", "default")).toThrow(/not a Swift type name/);
  });
});

describe("compile errors", () => {
  it("are grouped by variant module, with the job's paths, once each", () => {
    const line =
      "/cache/harness/swiftui/Variants/Sources/VarianceVariant1/Screens/Paywall.swift:12:5: error: oops";
    const errors = parseBuildErrors(
      [
        line,
        line,
        "/cache/harness/swiftui/Host/HostApp.swift:3:1: error: broken",
        "xcodebuild: error: no scheme",
      ].join("\n"),
    );
    expect(errors.byModule).toEqual(new Map([[1, ["Screens/Paywall.swift:12:5: oops"]]]));
    expect(errors.other).toEqual([
      "/cache/harness/swiftui/Host/HostApp.swift:3:1: error: broken",
      "no scheme",
    ]);
  });
});

describe("buildJob", () => {
  it("stubs a type the job didn't carry and builds again", async () => {
    const xcode = await fakeXcodebuild();
    const root = await tempDir();
    const failures = await buildJob(root, parseJob(await acmeHabitsSwiftUIJob()), noStubs(), signal);
    expect(failures).toEqual(new Map());
    expect(await xcode.builds()).toHaveLength(2);
    for (const index of [0, 1, 2]) {
      expect(await read(root, `Sources/VarianceVariant${index}/VarianceStubs.swift`)).toContain(
        "struct StreakBadge: View",
      );
    }
  });

  it("keeps stubs for the next job, except in a variant that declares the type itself", async () => {
    const xcode = await fakeXcodebuild();
    const root = await tempDir();
    const stubs = noStubs();
    const job = await acmeHabitsSwiftUIJob();
    await buildJob(root, parseJob(job), stubs, signal);
    const badge = {
      "Components/StreakBadge.swift": "struct StreakBadge: View { var body: some View { EmptyView() } }",
    };
    const own = {
      ...job,
      variants: [
        { id: "own-badge", files: badge },
        { id: "plain", files: {} },
      ],
    };
    expect(await buildJob(root, parseJob(own), stubs, signal)).toEqual(new Map());
    // The first job stubs and builds again; the second builds once.
    expect(await xcode.builds()).toHaveLength(3);
    await expect(read(root, "Sources/VarianceVariant0/VarianceStubs.swift")).rejects.toThrow(/ENOENT/);
    expect(await read(root, "Sources/VarianceVariant1/VarianceStubs.swift")).toContain("struct StreakBadge");
  });

  it("stubs a type a variant only mentions in a comment, but not in the variant that declares it", async () => {
    await fakeXcodebuild();
    const root = await tempDir();
    const job = await acmeHabitsSwiftUIJob();
    const screen = `// struct StreakBadge moved to the app\n${job.files["Screens/Paywall.swift"]}`;
    const badge = {
      "Components/StreakBadge.swift": "struct StreakBadge: View { var body: some View { EmptyView() } }",
    };
    const mixed = {
      ...job,
      files: { ...job.files, "Screens/Paywall.swift": screen },
      variants: [
        { id: "own-badge", files: badge },
        { id: "plain", files: {} },
      ],
    };
    expect(await buildJob(root, parseJob(mixed), noStubs(), signal)).toEqual(new Map());
    await expect(read(root, "Sources/VarianceVariant0/VarianceStubs.swift")).rejects.toThrow(/ENOENT/);
    expect(await read(root, "Sources/VarianceVariant1/VarianceStubs.swift")).toContain("struct StreakBadge");
  });

  it("never stubs the view being rendered, so a misnamed component is reported", async () => {
    await fakeXcodebuild();
    const job = parseJob({ ...(await acmeHabitsSwiftUIJob()), component: "PaywallScreen" });
    const failures = await buildJob(await tempDir(), job, noStubs(), signal);
    expect([...failures.values()][0]).toMatch(
      /VarianceEntry\.swift:\d+:5: cannot find 'PaywallScreen' in scope/,
    );
  });

  it("refuses a job that carries a file the harness writes itself", async () => {
    await fakeXcodebuild();
    const job = await acmeHabitsSwiftUIJob();
    const clash = parseJob({ ...job, files: { ...job.files, "Support/varianceentry.swift": "" } });
    await expect(buildJob(await tempDir(), clash, noStubs(), signal)).rejects.toThrow(
      "Support/varianceentry.swift is a name the SwiftUI harness uses",
    );
  });

  it("stubs a module the harness doesn't have", async () => {
    await fakeXcodebuild();
    const root = await tempDir();
    const job = await acmeHabitsSwiftUIJob();
    const screen = `import PaymentsKit\n${job.files["Screens/Paywall.swift"]}`;
    await buildJob(
      root,
      parseJob({ ...job, files: { ...job.files, "Screens/Paywall.swift": screen } }),
      noStubs(),
      signal,
    );
    expect(await read(root, "Package.swift")).toContain(
      '.target(name: "PaymentsKit", path: "Stubs/PaymentsKit")',
    );
  });

  it("reports a variant that doesn't compile with its own paths and builds the others without it", async () => {
    const xcode = await fakeXcodebuild();
    const root = await tempDir();
    const job = await acmeHabitsSwiftUIJob();
    const broken = { id: "broken", files: { "Theme/Tokens.swift": "BROKEN" } };
    const failures = await buildJob(
      root,
      parseJob({ ...job, variants: [...job.variants, broken] }),
      noStubs(),
      signal,
    );
    expect(failures).toEqual(new Map([["broken", "Theme/Tokens.swift:1:5: expected expression"]]));
    const screens = await read(root, "Sources/VarianceScreens/Screens.swift");
    expect(screens).toContain('case "wording"');
    expect(screens).not.toContain('case "broken"');
    // Stub, then drop the broken variant, then the build that succeeds.
    expect(await xcode.builds()).toHaveLength(3);
  });

  it("throws when the harness itself doesn't build, so every variant gets the error", async () => {
    await fakeXcodebuild({ harnessError: true });
    await expect(
      buildJob(await tempDir(), parseJob(await acmeHabitsSwiftUIJob()), noStubs(), signal),
    ).rejects.toThrow("The SwiftUI harness didn't build: Could not resolve package dependencies:");
  });

  it("builds the host app for the simulator with the harness's own DerivedData", async () => {
    const xcode = await fakeXcodebuild();
    const root = await tempDir();
    await buildEmptyHost(root, signal);
    expect((await xcode.builds())[0]).toEqual(
      expect.arrayContaining([
        "-destination",
        "generic/platform=iOS Simulator",
        "-derivedDataPath",
        "DerivedData",
      ]),
    );
    expect(await read(root, "Sources/VarianceScreens/Screens.swift")).toContain("default: nil");
  });
});
