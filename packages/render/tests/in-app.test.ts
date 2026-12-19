import { chmod, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { type AppBuild, projectFolders } from "../src/swiftui/app-build.js";
import {
  argumentLists,
  forSimulator,
  keptArguments,
  withoutBridgingHeader,
} from "../src/swiftui/compile-arguments.js";
import { buildDesign, type Design } from "../src/swiftui/design-library.js";
import { tempDir } from "./helpers/temp.js";

const ORIGINAL_PATH = process.env.PATH;
afterEach(() => {
  process.env.PATH = ORIGINAL_PATH;
});

const signal = new AbortController().signal;

/** Puts an `xcrun` first on the PATH that writes the library it's asked for, or fails printing `error`. */
async function fakeCompiler(error = "") {
  const bin = await tempDir();
  const script = `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
if (${JSON.stringify(error)}) { process.stderr.write(${JSON.stringify(error)}); process.exit(1); }
fs.writeFileSync(args[args.indexOf("-o") + 1], "");
`;
  await writeFile(path.join(bin, "xcrun"), script);
  await chmod(path.join(bin, "xcrun"), 0o755);
  process.env.PATH = `${bin}${path.delimiter}${ORIGINAL_PATH}`;
}

const SCREEN = "import SwiftUI\nstruct Home: View { var body: some View { Card() } }\n";
const CARD = "struct Card: View { var body: some View { Badge() } }\n";
const BADGE = "struct Badge: View { var body: some View { EmptyView() } }\n";
const OTHER = "struct Other {}\n";

/** An app on disk with a screen, a card it uses, a badge the card uses, and a file nobody uses. */
async function app() {
  const root = await tempDir();
  const files = {
    "App/Home.swift": SCREEN,
    "Kit/Card.swift": CARD,
    "Kit/Badge.swift": BADGE,
    "App/Other.swift": OTHER,
  };
  for (const [rel, text] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, rel)), { recursive: true });
    await writeFile(path.join(root, rel), text);
  }
  const build: AppBuild = {
    appPath: "/My.app",
    bundleId: "my.app",
    moduleName: "My",
    builtAt: 1,
    compileArguments: [],
    moduleOf: new Map(
      Object.keys(files).map((rel) => [path.join(root, rel), rel.startsWith("Kit/") ? "Kit" : "My"]),
    ),
  };
  return { root, build, design: { root, entry: "App/Home.swift", view: "Home", files } };
}

/** Adds or replaces files of the app, as if it had been built with them. */
async function writeInApp(build: AppBuild, root: string, files: Readonly<Record<string, string>>) {
  const modules = new Map(build.moduleOf);
  for (const [rel, text] of Object.entries(files)) {
    await writeFile(path.join(root, rel), text);
    modules.set(path.join(root, rel), rel.startsWith("Kit/") ? "Kit" : "My");
  }
  build.moduleOf = modules;
}

/** The design's own sources as they were compiled, in order, without the file that makes the screen. */
async function compiled(build: AppBuild, design: Design) {
  const library = await buildDesign(build, design, await tempDir(), signal);
  const folder = path.dirname(library);
  const names = (await readdir(folder)).filter((name) => /^\d+\.swift$/.test(name)).sort();
  return Promise.all(names.map((name) => readFile(path.join(folder, name), "utf8")));
}

const namesIn = (sources: string[]) => sources.map((text) => /file: "([^"]+)"/.exec(text)?.[1]).sort();

describe("the app's bridging header", () => {
  it("is left out with its path, for a file of a package", () => {
    const compileArguments = ["-F", "/frameworks", "-import-objc-header", "/app/My-Bridging.h", "-DDEBUG"];
    expect(withoutBridgingHeader(compileArguments)).toEqual(["-F", "/frameworks", "-DDEBUG"]);
  });
});

describe("a design's library", () => {
  it("has only the screen when nothing else changed, and reads the rest from the app", async () => {
    await fakeCompiler();
    const { build, design } = await app();
    const sources = await compiled(build, design);
    expect(namesIn(sources)).toEqual(["App/Home.swift"]);
    expect(sources[0]).toMatch(
      /^@testable import My\n#sourceLocation\(file: "App\/Home\.swift", line: 1\)\n/,
    );
  });

  it("has a changed file and every file that uses it, so the change shows", async () => {
    await fakeCompiler();
    const { build, design } = await app();
    const files = { ...design.files, "Kit/Badge.swift": BADGE.replace("EmptyView()", "Color.red") };
    const sources = await compiled(build, { ...design, files });
    expect(namesIn(sources)).toEqual(["App/Home.swift", "Kit/Badge.swift", "Kit/Card.swift"]);
    expect(sources[0]).toContain("@testable import My; @testable import Kit");
  });

  it("has the files that use a changed function, not only a changed type", async () => {
    await fakeCompiler();
    const { build, design } = await app();
    const badge = 'func badgeTitle() -> String { "New" }\n';
    const card = CARD.replace("Badge()", "Text(badgeTitle())");
    await writeFile(path.join(design.root, "Kit/Card.swift"), card);
    const files = { ...design.files, "Kit/Badge.swift": badge, "Kit/Card.swift": card };
    expect(namesIn(await compiled(build, { ...design, files }))).toContain("Kit/Card.swift");
  });

  it("leaves out the page the screen opens from, though the screen uses something else in its file", async () => {
    await fakeCompiler();
    const { build, design } = await app();
    const page = `typealias Opener = () -> Void
struct Page: View { var body: some View { Home() } }
extension Page { var home: Home { Home() } }
#Preview { Page() }
`;
    const screen = SCREEN.replace("{ var", "{ var opener: Opener?; var");
    await writeInApp(build, design.root, { "App/Page.swift": page });
    const files = { ...design.files, [design.entry]: screen, "App/Page.swift": page };
    expect(namesIn(await compiled(build, { ...design, files }))).toEqual(["App/Home.swift"]);
  });

  it.each([
    [
      "an extension of a type that isn't the app's",
      "Text(title).font(.card)",
      "extension Font { static var card: Font { .system(size: Badge.size) } }",
    ],
    [
      "a value whose code goes on after a brace",
      "Text(title)",
      'let title = ["a"].map { $0 }.joined(separator: Badge.name)',
    ],
    [
      "an extension of a type another file has a private one of",
      "Text(title).font(.card)",
      "extension Font { static var card: Font { .system(size: Badge.size) } }",
      "private enum Font {}",
    ],
    [
      "a function after an import of one type",
      "Text(title())",
      "import struct Foundation.Date\nfunc title() -> String { Badge.name }",
    ],
    ["the second of two values", "Text(title)", 'let prefix = "a", title = Badge.name'],
  ])("has a file used only for %s", async (_, body, helper, other = OTHER) => {
    await fakeCompiler();
    const { build, design } = await app();
    await writeInApp(build, design.root, { "Kit/Helper.swift": helper, "App/Other.swift": other });
    const files = {
      ...design.files,
      [design.entry]: SCREEN.replace("Card()", body),
      "Kit/Helper.swift": helper,
      "App/Other.swift": other,
      "Kit/Badge.swift": BADGE.replace("EmptyView()", "Color.red"),
    };
    expect(namesIn(await compiled(build, { ...design, files }))).toContain("Kit/Helper.swift");
  });

  it("has what the rest of a compiled file uses, so all of it is built with the change", async () => {
    await fakeCompiler();
    const { build, design } = await app();
    const card = `${CARD}struct Deck: View { var body: some View { Shelf(Badge()) } }\n`;
    const shelf = "struct Shelf: View { init(_ badge: Badge) {}; var body: some View { EmptyView() } }\n";
    await writeInApp(build, design.root, { "Kit/Card.swift": card, "Kit/Shelf.swift": shelf });
    const badge = BADGE.replace("EmptyView()", "Color.red");
    const files = {
      ...design.files,
      "Kit/Card.swift": card,
      "Kit/Shelf.swift": shelf,
      "Kit/Badge.swift": badge,
    };
    const names = namesIn(await compiled(build, { ...design, files }));
    expect(names).toEqual(["App/Home.swift", "Kit/Badge.swift", "Kit/Card.swift", "Kit/Shelf.swift"]);
  });

  it("leaves out files that use the same names as the screen's private or inner types", async () => {
    await fakeCompiler();
    const { build, design } = await app();
    const inner = "enum Badge {}\n";
    const screen = `${SCREEN}private extension EmptyView {}\nprivate enum Card {\n${inner}}\n`;
    const files = { ...design.files, [design.entry]: screen };
    expect(namesIn(await compiled(build, { ...design, files }))).toEqual(["App/Home.swift"]);
  });

  it("has a file the app was built without, which the app then has no copy of", async () => {
    await fakeCompiler();
    const { build, design } = await app();
    const sources = await compiled({ ...build, moduleOf: new Map() }, design);
    expect(namesIn(sources)).toContain("App/Other.swift");
    expect(sources[0]).toMatch(/^@testable import My\n/);
  });

  it("says a compile error once, at the design's own file and line", async () => {
    const error = "App/Home.swift:2:5: error: cannot find 'Nope' in scope\n";
    await fakeCompiler(`${error}note: something\n${error}`);
    const { build, design } = await app();
    await expect(compiled(build, design)).rejects.toThrow(
      /^App\/Home\.swift:2:5: cannot find 'Nope' in scope$/,
    );
  });
});

describe("the app's build", () => {
  it("is of an Xcode project above the screen, the nearest first, even for a folder that's gone", async () => {
    const root = await tempDir();
    await mkdir(path.join(root, "ios", "App.xcodeproj"), { recursive: true });
    await mkdir(path.join(root, "ios", "Sources"), { recursive: true });
    await mkdir(path.join(root, "shared"));
    await mkdir(path.join(root, "All.xcworkspace"));
    const both = [path.join(root, "ios"), root];
    expect(await projectFolders(root, "ios/Sources/Home.swift")).toEqual(both);
    expect(await projectFolders(root, "ios/Gone/Home.swift")).toEqual(both);
    expect(await projectFolders(root, "shared/Home.swift")).toEqual([root]);
  });

  it("gives a design the arguments that find and read modules, and none that say what to make", () => {
    const all = [
      "-module-name",
      "My",
      "-Onone",
      "-D",
      "DEBUG",
      "-DBETA",
      "-I",
      "/p",
      "-Xcc",
      "-I/h",
      "-F/f",
      "-c",
    ];
    expect(keptArguments(all)).toEqual(["-D", "DEBUG", "-DBETA", "-I", "/p", "-Xcc", "-I/h", "-F/f"]);
  });

  it("leaves out the file system cache, which is of one SDK", () => {
    const all = ["-Xcc", "-ivfsstatcache", "-Xcc", "/iphoneos.sdkstatcache", "-DDEBUG"];
    expect(keptArguments(all)).toEqual(["-DDEBUG"]);
  });

  it("compiles for the simulator, though Xcode may say how it compiles for a real iPhone", () => {
    const forPhone = [
      "-sdk",
      "/iPhoneOS.sdk",
      "-target",
      "arm64-apple-ios17.0",
      "-I",
      "/Products/Debug-iphoneos",
    ];
    const simulator = [
      ...["-sdk", "/iPhoneSimulator.sdk", "-target", "arm64-apple-ios17.0-simulator"],
      ...["-I", "/Products/Debug-iphonesimulator"],
    ];
    expect(forSimulator(forPhone, "/iPhoneSimulator.sdk")).toEqual(simulator);
    expect(forSimulator(simulator, "/iPhoneSimulator.sdk")).toEqual(simulator);
  });

  it("reads each list of arguments from Xcode's JSON, wherever the pieces it arrives in are cut", async () => {
    const lists = [
      ["-module-name", "Kit"],
      ["-module-name", "My", "-DA=[1]"],
    ];
    const json = JSON.stringify(
      Object.fromEntries(lists.map((list, index) => [`${index}.swift`, { swiftASTCommandArguments: list }])),
      null,
      2,
    );
    for (const size of [1, 7, json.length]) {
      const pieces = async function* () {
        for (let at = 0; at < json.length; at += size) yield json.slice(at, at + size);
      };
      const read: string[][] = [];
      for await (const list of argumentLists(pieces())) read.push(list);
      expect(read).toEqual(lists);
    }
  });
});
