import { mkdir, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { tempDir, tempRepo } from "../../../packages/runner/tests/helpers/repo.js";
import { type AssetFile, assetCatalogFiles, readAssets } from "../src/server/asset-catalogs.js";

const SCREEN = "App/Views/Game.swift";
const CARD = "App/Assets.xcassets/Cards/2C.imageset/2C.png";
const COLOR = "App/Views/Theme.xcassets/Felt.colorset/Contents.json";

const pathsOf = async (assets: Promise<AssetFile[]>) => (await assets).map((asset) => asset.path).sort();

async function writeIn(repo: string, rel: string, text: string) {
  await mkdir(path.dirname(path.join(repo, rel)), { recursive: true });
  await writeFile(path.join(repo, rel), text);
}

describe("the asset catalogs a SwiftUI preview carries", () => {
  it("are the app folder's catalogs, without third-party, build, test or other apps' ones, or app icons", async () => {
    const { repo } = await tempRepo({
      [SCREEN]: "",
      [CARD]: "card",
      [COLOR]: "{}",
      "App/Assets.xcassets/AppIcon.appiconset/icon.png": "icon",
      "App/Icons.xcassets/Contents.json": "{}",
      "App/Icons.xcassets/AppIcon.appiconset/icon.png": "icon",
      "App/Pods/Kit/Kit.xcassets/Logo.imageset/logo.png": "logo",
      "App/AppTests/Fixtures.xcassets/Logo.imageset/logo.png": "logo",
      "Widget/Media.xcassets/Logo.imageset/logo.png": "logo",
      "App/NotACatalog/2C.png": "card",
    });
    expect(await pathsOf(assetCatalogFiles(repo, SCREEN))).toEqual([CARD, COLOR]);
  });

  it("skip hidden files and paths too long for a render job, so one stray file can't refuse the job", async () => {
    const { repo } = await tempRepo({
      [SCREEN]: "",
      [CARD]: "card",
      "App/Assets.xcassets/.DS_Store": "finder",
      "App/Assets.xcassets/.hidden/Logo.imageset/logo.png": "logo",
      [`App/Assets.xcassets/${"Deep/".repeat(100)}logo.png`]: "logo",
    });
    expect(await pathsOf(assetCatalogFiles(repo, SCREEN))).toEqual([CARD]);
  });

  it("skip symlinks, so nothing outside the app is carried and a linked folder doesn't throw", async () => {
    const { repo } = await tempRepo({ [SCREEN]: "", [CARD]: "card" });
    const outside = await tempDir();
    await writeIn(outside, "Logo.imageset/secret.png", "secret");
    await symlink(
      path.join(outside, "Logo.imageset/secret.png"),
      path.join(repo, "App/Assets.xcassets/a.png"),
    );
    await symlink(path.join(outside, "Logo.imageset"), path.join(repo, "App/Assets.xcassets/Logo.imageset"));
    await symlink(path.join(outside, "gone.png"), path.join(repo, "App/Assets.xcassets/gone.png"));
    expect(await pathsOf(assetCatalogFiles(repo, SCREEN))).toEqual([CARD]);
  });

  it("read the working tree, so a changed or not yet committed image is drawn", async () => {
    const { repo } = await tempRepo({ [SCREEN]: "", [CARD]: "card", ".gitignore": "*.tmp\n" });
    await writeFile(path.join(repo, CARD), "redrawn card");
    await writeIn(repo, COLOR, "{}");
    await writeIn(repo, `${COLOR}.tmp`, "ignored");
    const assets = await assetCatalogFiles(repo, SCREEN);
    expect(assets.map((asset) => asset.path).sort()).toEqual([CARD, COLOR]);
    expect(new TextDecoder().decode((await readAssets(assets))[CARD])).toBe("redrawn card");
  });

  it("leave out a catalog that passes the size limit, and say so once", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { repo } = await tempRepo({ [SCREEN]: "", [CARD]: "a big card", [COLOR]: "{}" });
    expect(await pathsOf(assetCatalogFiles(repo, SCREEN, 5))).toEqual([COLOR]);
    await assetCatalogFiles(repo, SCREEN, 5);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toContain("left App/Assets.xcassets out of previews");
  });
});
