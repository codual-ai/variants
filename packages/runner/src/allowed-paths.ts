import path from "node:path";
import type { Platform } from "@codual/variants-core";

/** The source files a variant may change for each platform: screen code only. */
const SCREEN_EXTENSIONS: Readonly<Record<Platform, readonly string[]>> = {
  ios: [".swift"],
  android: [".kt"],
  "react-native": [".tsx", ".ts", ".jsx", ".js"],
};

// Folders that hold build output, dependencies or scripts, never screens. Compared lowercased, since macOS and
// Windows ignore case.
const FORBIDDEN_FOLDERS: ReadonlySet<string> = new Set([
  "node_modules",
  "build",
  "dist",
  "scripts",
  "fastlane",
  "pods",
  "buildsrc",
  "gradle",
]);

// React Native screens live in JavaScript; its native projects are build setup.
const NATIVE_FOLDERS: ReadonlySet<string> = new Set(["ios", "android"]);

// Source files that configure the build rather than draw a screen.
const CONFIG_FILE = /(\.config\.[cm]?[jt]s|\.d\.ts)$|^(Package|Project|Workspace|Dangerfile)\.swift$/;

/** Why a variant may not change `rel` (a path relative to the worktree, with `/` separators), or undefined when it may. */
export function forbiddenReason(platform: Platform, rel: string): string | undefined {
  const parts = rel.split("/");
  const name = parts.at(-1) ?? "";
  if (parts.some((part) => part.startsWith("."))) return "dotfiles and dot folders are off limits";
  const folders = parts.slice(0, -1).map((folder) => folder.toLowerCase());
  if (folders.some((folder) => FORBIDDEN_FOLDERS.has(folder)))
    return "it is build, script or dependency code";
  if (platform === "react-native" && folders.some((folder) => NATIVE_FOLDERS.has(folder))) {
    return "native project files are off limits for a React Native screen";
  }
  if (CONFIG_FILE.test(name)) return "it configures the build";
  if (!SCREEN_EXTENSIONS[platform].includes(path.extname(name))) {
    return `only ${SCREEN_EXTENSIONS[platform].join(", ")} screen files can change`;
  }
  return undefined;
}

/**
 * Why a variant may not change `rel` given the selection's files, or undefined when it may: a file that already
 * exists must be one of `screenFiles`, and a new one must sit in a folder beside one of them.
 */
export function outsideSelectionReason(
  rel: string,
  isNew: boolean,
  screenFiles: readonly string[],
): string | undefined {
  if (screenFiles.includes(rel)) return undefined;
  if (isNew && screenFiles.some((file) => path.posix.dirname(file) === path.posix.dirname(rel)))
    return undefined;
  return "only the selection's files can change, plus new files beside them";
}
