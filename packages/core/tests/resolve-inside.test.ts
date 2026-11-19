import { chmodSync, realpathSync, symlinkSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolveInside } from "../src/index.js";
import { tempDir } from "./helpers/temp.js";

describe("resolveInside", () => {
  it("resolves a path inside the project, including one that doesn't exist yet", async () => {
    const root = await tempDir({ "Sources/App.swift": "" });
    const real = realpathSync(root);
    expect(resolveInside(root, "Sources/App.swift")).toBe(path.join(real, "Sources/App.swift"));
    expect(resolveInside(root, "Sources/New/Screen.swift")).toBe(path.join(real, "Sources/New/Screen.swift"));
  });

  it("refuses paths that climb out of the project", async () => {
    const root = await tempDir();
    expect(() => resolveInside(root, "../outside.swift")).toThrow(/outside the project/);
    expect(() => resolveInside(root, "Sources/../../outside.swift")).toThrow(/outside the project/);
    expect(() => resolveInside(root, "/etc/hosts")).toThrow(/outside the project/);
  });

  it.each(["", ".", "./", "Sources/.."])("refuses the project folder itself (%j)", async (rel) => {
    const root = await tempDir();
    expect(() => resolveInside(root, rel)).toThrow(/outside the project/);
  });

  it.each([".git/config", ".GIT/hooks/pre-commit", "app/.git/HEAD", ".git./config", ".git /config"])(
    "refuses git's own files (%s)",
    async (rel) => {
      const root = await tempDir();
      expect(() => resolveInside(root, rel)).toThrow(/inside \.git/);
    },
  );

  it.each(["alias/config", "alias/hooks/new-hook"])(
    "refuses git's own files through a symlink (%s)",
    async (rel) => {
      const root = await tempDir({ ".git/config": "" });
      symlinkSync(path.join(root, ".git"), path.join(root, "alias"), "junction");
      expect(() => resolveInside(root, rel)).toThrow(/inside \.git/);
    },
  );

  it("refuses a path with a null byte", async () => {
    const root = await tempDir();
    expect(() => resolveInside(root, "App\0.swift")).toThrow(/null byte/);
  });

  it("refuses a path through a file, as if it were a folder", async () => {
    const root = await tempDir({ "App.swift": "" });
    expect(() => resolveInside(root, "App.swift/x.swift")).toThrow(/can't be checked/);
  });

  it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
    "refuses a path through a folder it can't read, which could hide a symlink",
    async () => {
      const root = await tempDir({ "locked/inner/App.swift": "" });
      chmodSync(path.join(root, "locked"), 0o000);
      try {
        expect(() => resolveInside(root, "locked/inner/App.swift")).toThrow(/can't be checked/);
      } finally {
        chmodSync(path.join(root, "locked"), 0o755);
      }
    },
  );

  it("refuses a symlink loop", async () => {
    const root = await tempDir();
    symlinkSync(path.join(root, "b"), path.join(root, "a"), "junction");
    symlinkSync(path.join(root, "a"), path.join(root, "b"), "junction");
    expect(() => resolveInside(root, "a/App.swift")).toThrow(/can't be checked/);
  });

  it("works when the project folder itself is reached through a symlink", async () => {
    const real = await tempDir({ "App.swift": "" });
    const holder = await tempDir();
    const linked = path.join(holder, "project");
    symlinkSync(real, linked, "junction");
    expect(resolveInside(linked, "App.swift")).toBe(path.join(realpathSync(real), "App.swift"));
  });

  it("allows names that merely start with two dots", async () => {
    const root = await tempDir();
    expect(resolveInside(root, "..notes.swift")).toBe(path.join(realpathSync(root), "..notes.swift"));
  });

  it("refuses a symlinked folder that points outside the project", async () => {
    const root = await tempDir();
    const outside = await tempDir();
    symlinkSync(outside, path.join(root, "Sources"), "junction");
    expect(() => resolveInside(root, "Sources/App.swift")).toThrow(/outside the project/);
    expect(() => resolveInside(root, "Sources/New/App.swift")).toThrow(/outside the project/);
  });

  it.skipIf(process.platform === "win32")(
    "refuses a broken symlink, since writing through it would land outside",
    async () => {
      const root = await tempDir();
      const outside = await tempDir();
      symlinkSync(path.join(outside, "missing.swift"), path.join(root, "App.swift"));
      expect(() => resolveInside(root, "App.swift")).toThrow(/can't be checked safely/);
    },
  );

  it("allows a symlink that stays inside the project", async () => {
    const root = await tempDir({ "Shared/App.swift": "" });
    symlinkSync(path.join(root, "Shared"), path.join(root, "Sources"), "junction");
    expect(resolveInside(root, "Sources/App.swift")).toBe(path.join(realpathSync(root), "Shared/App.swift"));
  });

  it.each(["GIT~1/config", "git~2/HEAD", ".git::$INDEX_ALLOCATION/config", ".git:stream"])(
    "refuses %s, which Windows treats as .git",
    async (rel) => {
      const root = await tempDir();
      expect(() => resolveInside(root, rel)).toThrow(/inside \.git/);
    },
  );
});
