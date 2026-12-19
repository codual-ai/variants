import { describe, expect, it } from "vitest";
import {
  afterLastTry,
  classifyFailure,
  failureOf,
  isCodesFault,
  TOOK_TOO_LONG,
} from "../src/server/preview-failure.js";

// What the renderers and the previews really say, word for word.
const SAID = {
  simulator: [
    TOOK_TOO_LONG,
    "Another Codual preview host (process 4182) is still using this cache's simulators or harness. Stop it, then try again.",
    "Another Codual window is using the simulator, so this preview couldn't be drawn.",
    "simctl install didn't finish within 180 s.",
    "It didn't render within 60 s.",
    "Command failed: xcrun simctl launch --terminate-running-process 1234 host.codual",
    "The render JVM didn't start in time.",
    "The Compose harness didn't start: Gradle stopped",
    "Metro didn't start within 120 s; see metro.log in the harness.",
    "The previews stopped before this one could start.",
    "Couldn't download Expo Go (HTTP 503). Check the connection and try again.",
    "Downloading Gradle 8.14 failed: HTTP 502.",
    "fetch failed",
    'The screen didn\'t render: no "rendered" signal within 30 s.',
  ],
  code: [
    "SyntaxError: screens/Paywall.tsx: Unexpected token (12:3)",
    "Paywall.swift:12:5: cannot find 'PlanRow' in scope",
    "Paywall.kt:3:9 Unresolved reference: PlanRow",
    "Calling the composable: No value passed for parameter 'plans'",
    "Paywall.kt has no function named PaywallScreen.",
    "",
  ],
  crash: [
    "The screen didn't render: TypeError: plans is undefined.",
    "TypeError: undefined is not an object (evaluating 'plans.map')",
    "The app crashed: EXC_BREAKPOINT in StickerDeck.card(at:) (StickerDeck.swift:42).",
    "The app crashed: SIGABRT.",
  ],
  app: [
    "Codual couldn't build the app: Garden/PlantStore.swift:3:5: error: cannot find 'Nope' in scope",
    "The app crashed as it started: SIGABRT.",
    "The app crashed as it started: EXC_BREAKPOINT in PlantStore.load() (PlantStore.swift:12).",
  ],
  setup: [
    'No installed iOS simulator runtime supports "iPhone 16". Install one in Xcode\'s settings.',
    "iOS rendering needs macOS with Xcode's simulators.",
    "Compose rendering needs the Android SDK with the android-36 platform, which isn't in /sdk. Install it with Android Studio's SDK Manager, or set ANDROID_HOME.",
    "Codual couldn't build PaywallView without arguments; add a #Preview to its file so Codual knows how to show it.",
    "Codual couldn't use PaywallView's #Preview; it needs a store.",
    "Codual can't read this screen's code yet.",
    "Codual couldn't find the app: no Xcode project above the screen's file makes one.",
  ],
} as const;

describe("why a preview failed", () => {
  it.each(SAID.simulator)("puts the simulator first for %j", (error) => {
    expect(classifyFailure(error).kind).toBe("simulator");
  });

  it.each(SAID.code)("puts the design's code first for %j", (error) => {
    expect(classifyFailure(error).kind).toBe("code");
  });

  it.each(SAID.crash)("says the design crashed for %j", (error) => {
    expect(classifyFailure(error)).toEqual({ kind: "crash", reason: "This design crashed when it opened." });
  });

  it.each(SAID.app)("puts the app first for %j", (error) => {
    expect(classifyFailure(error).kind).toBe("app");
    expect(isCodesFault(error)).toBe(false);
  });

  it("says your current screen's own crash or build error is in your app, and leaves any other as it is", () => {
    expect(failureOf(SAID.crash[0], true)).toEqual({
      kind: "app",
      reason: "This screen crashed when it opened.",
    });
    expect(failureOf(SAID.code[0], true).reason).toBe("This screen's code doesn't build.");
    expect(failureOf(SAID.crash[0], false)).toEqual(classifyFailure(SAID.crash[0]));
    expect(failureOf(SAID.setup[0], true)).toEqual(classifyFailure(SAID.setup[0]));
    expect(failureOf(SAID.simulator[0], true).kind).toBe("simulator");
  });

  it.each(SAID.setup)("says what previews need for %j", (error) => {
    expect(classifyFailure(error).kind).toBe("setup");
  });

  it.each([
    ["simctl io didn't finish within 30 s.", "The simulator took too long."],
    ["Paywall.swift:12:5: cannot find 'PlanRow' in scope", "This design's code doesn't build."],
    ["TypeError: plans is undefined", "This design crashed when it opened."],
    [
      "Paywall.tsx imports ../Theme, which is outside the screen's files.",
      "This design's preview couldn't be drawn.",
    ],
    ["iOS rendering needs macOS with Xcode's simulators.", "Previews of iOS screens need a Mac with Xcode."],
  ])("says why in a plain sentence for %j", (error, reason) => {
    expect(classifyFailure(error).reason).toBe(reason);
  });

  it("reads a compile error that only mentions the simulator's words as the code's", () => {
    expect(classifyFailure("Timer.swift:4:2: 'took too long' is not a member").kind).toBe("code");
    expect(classifyFailure("My App/Cart.swift:3:1: no such type").reason).toBe(
      "This design's code doesn't build.",
    );
    expect(classifyFailure("Paywall.kt:9:1 Unresolved reference: simctl").kind).toBe("code");
  });

  it("says, after every try, that another window is using the simulator, or that it didn't respond", () => {
    const busy = classifyFailure(
      "Another Codual preview host (process 7) is still using this cache's simulators.",
    );
    expect(afterLastTry(busy)).toBe("Another Codual window is using the simulator.");
    expect(afterLastTry(classifyFailure("Metro exited with code 1."))).toBe("The simulator didn't respond.");
  });
});
