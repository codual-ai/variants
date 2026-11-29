import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { tempRepo } from "../../../packages/runner/tests/helpers/repo.js";
import { assetCatalogFiles } from "../src/server/asset-catalogs.js";

const SCREEN = "App/Views/Game.swift";
const CARD = "App/Assets.xcassets/Cards/2C.imageset/2C.png";
const COLOR = "App/Views/Theme.xcassets/Felt.colorset/Contents.json";

const pathsOf = async (assets: Promise<Record<string, Uint8Array>>) => Object.keys(await assets).sort();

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

  it("read the working tree, so a changed or not yet committed image is drawn", async () => {
    const { repo } = await tempRepo({ [SCREEN]: "", [CARD]: "card", ".gitignore": "*.tmp\n" });
    await writeFile(path.join(repo, CARD), "redrawn card");
    await mkdir(path.join(repo, path.dirname(COLOR)), { recursive: true });
    await writeFile(path.join(repo, COLOR), "{}");
    await writeFile(path.join(repo, `${COLOR}.tmp`), "ignored");
    const assets = await assetCatalogFiles(repo, SCREEN);
    expect(Object.keys(assets).sort()).toEqual([CARD, COLOR]);
    expect(new TextDecoder().decode(assets[CARD])).toBe("redrawn card");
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
