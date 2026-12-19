/**
 * Why a preview failed, as people read it: the simulator (it may pass, so Codual tries again), the design's code, the
 * design crashing the app as it opened, the user's own app, or something previews need that Codual can't provide.
 */
export type PreviewFailure =
  | { kind: "simulator"; reason: string }
  | { kind: "code"; reason: string }
  | { kind: "crash"; reason: string }
  | { kind: "app"; reason: string }
  | { kind: "setup"; reason: string };

export type FailureKind = PreviewFailure["kind"];

/** Why a preview the simulator failed still has none after every automatic try. */
export const NO_RESPONSE = "The simulator didn't respond.";
const WAS_BUSY = "Another Codual window was using the simulator.";

/** Why a preview failed when it ran out of time. */
export const TOOK_TOO_LONG = "The simulator took too long.";

const NO_IOS_RUNTIME = /^No installed iOS simulator runtime/;
const NO_MAC = /^iOS rendering needs macOS/;
const NO_ANDROID_SDK = /^Compose rendering needs the Android SDK/;
const NO_SWIFT_PREVIEW = /^Codual couldn't build \S+ without arguments/;
const UNUSABLE_SWIFT_PREVIEW = /^Codual couldn't use \S+'s #Preview/;
const APP_NOT_BUILT = /^Codual couldn't build the app: /;
const APP_CRASHED = /^The app crashed as it started/;
const NO_APP = /^Codual couldn't find the app: /;
const UNREADABLE_SCREEN = /^Codual (?:can't read this screen's code|reads one screen at a time)/;
const SIMULATOR_BUSY = /^Another Codual (?:window|preview host)/;
const TOO_LONG =
  /^(?:The simulator took too long|(?:xcodebuild|simctl \S+) didn't finish within|It didn't render within|The screen didn't render: no "rendered" signal within)/;
const OFFLINE =
  /^(?:fetch failed|Couldn't (?:download|unpack) Expo Go|Downloading Gradle|The (?:Gradle \S+|Expo Go) download doesn't match|Couldn't install the render harness's packages)/;
const NOT_RESPONDING =
  /^(?:The (?:Compose harness|render JVM) (?:didn't start|exited while starting|stopped twice|didn't report)|Metro (?:didn't start|exited)|Couldn't (?:start the render JVM|run Gradle|find a free port for Metro)|The renderer was stopped|The previews stopped before|Command failed: xcrun simctl)/;
// A compiler's `File.swift:3:5: …` or `File.kt:3:5 …`, Metro's `SyntaxError: File.tsx: …`, the builds' own words, and
// the Compose entry's checks.
const DOESNT_BUILD =
  /^(?:[^:\n]+\.\w+:\d+:\d+[: ]|SyntaxError: [^:\n]+\.\w+: |The build failed|Calling the composable|\S+ has no function named|(?:The entry )?\S+ isn't a Kotlin)/;

// What the app reported as it drew the screen (the screen's own error, or a JavaScript one), or its crash report.
const CRASH = /^(?:The screen didn't render: |[A-Z][A-Za-z]*Error\b|The app crashed: )/;

const simulator = (reason: string): PreviewFailure => ({ kind: "simulator", reason });
const code = (reason: string): PreviewFailure => ({ kind: "code", reason });
const crash = (reason: string): PreviewFailure => ({ kind: "crash", reason });
const app = (reason: string): PreviewFailure => ({ kind: "app", reason });
const setup = (reason: string): PreviewFailure => ({ kind: "setup", reason });

/** Each pattern matches the start of what a renderer says; the first that matches wins. */
const RULES: readonly (readonly [RegExp, PreviewFailure])[] = [
  [NO_IOS_RUNTIME, setup("Previews need an iOS simulator runtime. Install one in Xcode's settings.")],
  [NO_MAC, setup("Previews of iOS screens need a Mac with Xcode.")],
  [NO_ANDROID_SDK, setup("Previews need the Android SDK. Install it with Android Studio's SDK Manager.")],
  [NO_SWIFT_PREVIEW, setup("Previews need a #Preview for this screen. Add one to its file.")],
  [UNUSABLE_SWIFT_PREVIEW, setup("Codual can't use this screen's #Preview yet.")],
  [APP_NOT_BUILT, app("Your app doesn't build.")],
  [APP_CRASHED, app("Your app crashed when it started.")],
  [NO_APP, setup("Previews are drawn in your app, and Codual found no Xcode project for it.")],
  [UNREADABLE_SCREEN, setup("Codual can't read this screen's code yet.")],
  [SIMULATOR_BUSY, simulator(WAS_BUSY)],
  [TOO_LONG, simulator(TOOK_TOO_LONG)],
  [OFFLINE, simulator("Codual couldn't download what previews need. Check your internet connection.")],
  [NOT_RESPONDING, simulator(NO_RESPONSE)],
  [DOESNT_BUILD, code("This design's code doesn't build.")],
  [CRASH, crash("This design crashed when it opened.")],
];

/** What any other failure is: the design's, never retried, so an unknown failure can't loop. */
const UNKNOWN = code("This design's preview couldn't be drawn.");

/** Whether the code the screen was drawn with is at fault: it doesn't build, or it crashed. */
export function isCodesFault(error: string): boolean {
  const failure = classifyFailure(error);
  return failure.kind === "crash" || (failure.kind === "code" && failure !== UNKNOWN);
}

/** Why a simulator failure still has no preview after every automatic try: another window, or no answer. */
export const afterLastTry = ({ reason }: PreviewFailure) =>
  reason === WAS_BUSY ? "Another Codual window is using the simulator." : NO_RESPONSE;

/** Whether a SwiftUI screen couldn't be drawn for want of a preview Codual can use, as sample data gives it. */
export const needsSample = (error: string) =>
  NO_SWIFT_PREVIEW.test(error) || UNUSABLE_SWIFT_PREVIEW.test(error);

/** Sorts a renderer's error, or a saved reason from an older version, by the words the renderers use. */
export function classifyFailure(error: string): PreviewFailure {
  return RULES.find(([pattern]) => pattern.test(error))?.[1] ?? UNKNOWN;
}

/**
 * Why the preview of a design, or of your current screen, failed. Where that screen's own code is at fault, your app is,
 * since no design changed it.
 */
export function failureOf(error: string, isCurrentScreen: boolean): PreviewFailure {
  const failure = classifyFailure(error);
  if (!isCurrentScreen || !isCodesFault(error)) return failure;
  return app(
    failure.kind === "crash" ? "This screen crashed when it opened." : "This screen's code doesn't build.",
  );
}

/** Whether the app crashed, as it started or with a design. */
export const isCrash = (error: string) => APP_CRASHED.test(error) || classifyFailure(error).kind === "crash";

/** The error in the compiler's or the app's own words, without what Codual's renderer puts before it. */
export const errorWords = (error: string) => error.replace(APP_NOT_BUILT, "");
