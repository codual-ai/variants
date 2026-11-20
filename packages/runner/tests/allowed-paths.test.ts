import { describe, expect, it } from "vitest";
import { forbiddenReason } from "../src/allowed-paths.js";

describe("which files a variant may change", () => {
  it.each([
    ["ios", "App/Screens/Paywall.swift"],
    ["android", "app/src/main/java/app/PaywallScreen.kt"],
    ["react-native", "src/screens/Paywall.tsx"],
    ["react-native", "app/(tabs)/index.js"],
  ] as const)("lets %s change %s", (platform, rel) => {
    expect(forbiddenReason(platform, rel)).toBeUndefined();
  });

  it.each([
    ["ios", "Package.swift"],
    ["ios", "App/Info.plist"],
    ["ios", "Pods/Lib/View.swift"],
    ["ios", "App/.Hidden/View.swift"],
    ["android", "app/build.gradle.kts"],
    ["android", "buildSrc/src/main/kotlin/Deps.kt"],
    ["android", "BUILD/generated/Screen.kt"],
    ["react-native", "android/app/src/main/java/MainActivity.kt"],
    ["react-native", "src/types.d.ts"],
    ["react-native", "babel.config.cjs"],
    ["react-native", ".git/hooks/pre-commit.js"],
    ["react-native", "src/Screen.TSX"],
  ] as const)("refuses %s changing %s", (platform, rel) => {
    expect(forbiddenReason(platform, rel)).toEqual(expect.any(String));
  });
});
