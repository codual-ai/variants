import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseJob } from "../src/job.js";
import { hostCatalogFiles } from "../src/swiftui/asset-catalog.js";
import { buildJob } from "../src/swiftui/build-job.js";
import { acmeHabitsSwiftUIJob } from "./helpers/acme-habits.js";
import { fakeXcodebuild } from "./helpers/fake-xcodebuild.js";
import { tempDir } from "./helpers/temp.js";

const bytes = (text: string) => new TextEncoder().encode(text);
const signal = new AbortController().signal;
const noStubs = () => ({ types: new Set<string>(), modules: new Set<string>() });

describe("the host app's asset catalog", () => {
  it("puts each of the app's catalogs in its own group, keeping the paths inside it", () => {
    const files = hostCatalogFiles({
      "Widget/Media.xcassets/Logo.imageset/logo.png": bytes("widget"),
      "App/Assets.xcassets/Cards/Classic/2C.imageset/2C.png": bytes("card"),
      "App/Assets.xcassets/Contents.json": bytes("{}"),
    });
    expect([...files.keys()].sort()).toEqual([
      "Catalog0/Cards/Classic/2C.imageset/2C.png",
      "Catalog0/Contents.json",
      "Catalog1/Contents.json",
      "Catalog1/Logo.imageset/logo.png",
      "Contents.json",
      "VariantsHostColor.colorset/Contents.json",
    ]);
    expect(files.get("Catalog0/Contents.json")).toEqual(bytes("{}"));
  });

  it("still holds an asset when the job carries none, so the compiled catalog replaces an earlier job's", () => {
    expect([...hostCatalogFiles({}).keys()]).toEqual([
      "Contents.json",
      "VariantsHostColor.colorset/Contents.json",
    ]);
  });

  it("is written into the host app before the job builds, and refuses files outside a catalog", async () => {
    await fakeXcodebuild();
    const root = await tempDir();
    const png = "App/Assets.xcassets/Seal.imageset/seal.png";
    const job = parseJob({ ...(await acmeHabitsSwiftUIJob()), assets: { [png]: bytes("seal") } });
    await buildJob(root, job, noStubs(), signal);
    const written = path.join(root, "Host/Assets.xcassets/Catalog0/Seal.imageset/seal.png");
    expect(await readFile(written, "utf8")).toBe("seal");
    const outside = { ...(await acmeHabitsSwiftUIJob()), assets: { "App/seal.png": bytes("seal") } };
    expect(() => parseJob(outside)).toThrow("assets are files in a .xcassets folder");
  });
});
