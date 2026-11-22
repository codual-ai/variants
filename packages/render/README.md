# @variance/render

Renders variants of a screen from their real code and returns a PNG of each. Variance never builds or runs
your app: it copies the screen and the design-system files it needs into its own small harness project, stubs
what only the app has (navigation, state, native modules, network), and renders there.

React Native and SwiftUI render on iOS, on a simulator Variance creates for itself. Jetpack Compose renders on
the JVM, with no emulator.

## How React Native rendering works

- **A warm host.** `start()` creates (or reuses) a simulator named "Variance iPhone 16", boots it, installs
  Expo Go there, starts Metro for the harness, and opens the harness in Expo Go. Variance only ever targets
  that simulator by its UDID; it never uses or changes other simulators.
- **One variant at a time.** For each variant, its changed files are written over the screen's files and
  Fast Refresh applies them. The harness app reports when that exact render has been drawn, and only then is
  the screenshot taken with `xcrun simctl io <udid> screenshot`. A variant that fails to compile or throws
  yields its error, and the next variant still renders.
- **Stubs.** Any import the job doesn't carry is replaced by a generated module that exports exactly the
  names its importers use. Hooks return fake data, components render their children, flags such as
  `isLoading` read as false, and missing images become a transparent placeholder. To show real-looking data,
  include your own version of the module in the job's files.

## How SwiftUI rendering works

- **A warm host.** `start()` builds Variance's own small Xcode project (a host app linking a local Swift
  package) with no variants, boots Variance's simulator, and launches the host there.
- **One build per job.** Each variant's Swift files (the screen's files with the variant's on top) become
  their own module in the package, so variants can declare the same types and one incremental build compiles
  them all. The host then shows each variant in turn, reports when it has been drawn, and only then is the
  screenshot taken. A variant that doesn't compile yields its compiler errors, with the job's paths, and the
  others still render.
- **Stubs.** A type the screen uses but the job doesn't carry becomes a view that shows the content it wraps,
  or a box labeled with its name; an `import` of a module the harness doesn't have gets an empty module.
  Anything used another way (a view model, a model with fields) stays a compile error: include a real or fake
  version of it in the job's files.

## Use it

```ts
import { createReactNativeRenderer } from "@variance/render";

const renderer = createReactNativeRenderer();
await renderer.start();
for await (const result of renderer.render({
  entry: "screens/Paywall.tsx",
  files: { "screens/Paywall.tsx": "…", "theme/tokens.ts": "…" },
  aliases: { "@/": "" },
  variants: [{ id: "compact", files: { "screens/Paywall.tsx": "…" } }],
  device: "iPhone 16",
  appearance: "light",
})) {
  if ("png" in result) console.log(result.variantId, result.durationMs);
  else console.error(result.variantId, result.error);
}
await renderer.stop();
```

Or from the command line, with a folder of files and one subfolder per variant:

```sh
variance-render rn --entry screens/Paywall.tsx --files ./screen --variants ./variants --out ./renders --alias @/=
variance-render swiftui --entry Screens/Paywall.swift --files ./screen --variants ./variants --out ./renders
```

`createSwiftUIRenderer()` takes the same jobs. Its `component` is the view type to render, built with no
arguments; by default it is the type named after the entry file (`Paywall` for `Screens/Paywall.swift`).

## How Jetpack Compose rendering works

- **A warm Gradle daemon and a warm render JVM.** `start()` downloads a pinned Gradle into the harness
  (checked against its SHA-256), starts its daemon with the harness's own Gradle home, and starts one render
  JVM whose Android runtime (Robolectric's native graphics) is set up once, by rendering a blank screen.
- **Compile, then render.** Each variant is its own Gradle module (one folder per position, so the next job
  compiles incrementally); one build compiles them all. The render JVM then renders each variant with
  Roborazzi, loading its classes in a fresh class loader, so no variant sees another's code. A variant
  rendered only when the JVM has written the PNG and then this render's id. Compile errors come back as that
  variant's error, named by the job's paths, and the other variants still render.
- **What you send.** The job's `.kt` files. Without `component`, the entry's `@Preview` composable renders: its
  only one, or the one named after the file (a private preview is fine). `device` is Robolectric qualifiers,
  such as `w411dp-h891dp-420dpi`; `dark` adds the night qualifier.
- **Stubs.** Each R class the screen reads gets placeholder resources: strings read as their name
  (`restore_purchases` shows "Restore purchases"), colors are gray, and drawables and mipmaps are transparent.
  The render JVM carries every resource the session has needed, and restarts when a job needs new ones. A
  missing type the screen only names as a type becomes an empty interface. Kotlin can't fake anything else
  safely, so any other missing import fails that variant with a message naming it; add it, or a stand-in, to
  the job.
- **If the render JVM dies,** it is started again once and the render retried; a second death fails that
  variant with the end of the JVM's log.

```sh
variance-render compose --entry ui/PaywallScreen.kt --files ./screen --variants ./variants --out ./renders
```

## Known limits

- Compose: after a render times out, its JVM is stopped, and the next render's start of a fresh JVM counts
  against that render's time limit.
- Compose: `clean` stops only daemons of the Gradle Variance downloads; a daemon started through a custom
  `gradle` option is left to its idle timeout.
- SwiftUI: stubbed types carry across the jobs of one session, so a later job that imports a real framework
  type with the same name as an earlier stub can get the placeholder instead.
- SwiftUI: the screenshot is taken two frames after the screen appears, so content that animates or loads
  after appearing may be captured mid-change.
- SwiftUI: the first variant's `durationMs` includes the build for the whole job.

## What it needs and keeps

- macOS with Xcode and an iOS simulator runtime, Node 22.12 or later, and npm.
- One iOS render host runs per cache at a time, since React Native and SwiftUI share Variance's simulators.
- The first `start()` downloads Expo Go (about 450 MB) and installs the harness's packages (about 550 MB)
  with install scripts turned off. Both are kept in `~/Library/Caches/variance` (or `VARIANCE_CACHE_DIR`),
  along with the list of simulators Variance created. The SwiftUI harness keeps its build there too.
- `stop()` shuts the simulator down but keeps it, so the next start is quick.
  `variance-render clean` deletes Variance's simulators and everything it keeps in the cache.
- Compose needs JDK 17 or later (`JAVA_HOME` or `java` on the path) and the Android SDK with the android-36
  platform (`ANDROID_HOME`, or Android Studio's default place); Variance never changes the SDK. The first
  `start()` downloads Gradle (about 130 MB) and the libraries and Robolectric jar (about 1.5 GB) into
  `harness/compose` in the same cache. `stop()` stops the render JVM and the Gradle daemon. After a crash,
  the render JVM exits when its input closes, and the daemon after 30 idle minutes.
