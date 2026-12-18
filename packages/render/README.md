# @codual/variants-render

Renders variants of a screen from their real code and returns a PNG of each. SwiftUI screens are drawn inside your
app, which Codual builds. For React Native and Jetpack Compose, Codual never builds or runs your app: it copies the
screen and the design-system files it needs into its own small harness project, stubs what only the app has
(navigation, state, native modules, network), and renders there.

React Native and SwiftUI render on iOS, on a simulator Codual creates for itself. Jetpack Compose renders on
the JVM, with no emulator.

## How React Native rendering works

- **A warm host.** `start()` creates (or reuses) a simulator named "Codual iPhone 16", boots it, installs
  Expo Go there, starts Metro for the harness, and opens the harness in Expo Go. Codual only ever targets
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

- **Your app, built by Codual.** The job's `app` is your app's folder and a name for its files as they are now (`root`,
  `revision`). Codual builds the app with Xcode into its own cache, so your own builds are left alone. The first build
  takes as long as a clean build of your app. It's built again, incrementally, when `revision` changes or the renderer
  starts. If the app doesn't build, the result is that error.
- **A small library per variant.** Only the screen's file, the files the variant changed and those that use what they
  declare are compiled. Everything else is the app's own code, so nothing is stubbed. A variant that doesn't compile
  yields its compiler errors, with the job's paths, and the others still render.
- **One running app.** It runs on Codual's simulator, and loads each variant in turn in a window over its own. It
  reports when the variant has been drawn, and only then is the screenshot taken. The app starts as it always does, its
  network requests included. It is launched with `CODUAL_VARIANTS=1`, which your app can check to leave out analytics.

A screen that needs arguments is drawn from its file's `#Preview`. One with neither can't be drawn, and nor can a widget.

## Use it

```ts
import { createReactNativeRenderer } from "@codual/variants-render";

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
variants-render rn --entry screens/Paywall.tsx --files ./screen --variants ./variants --out ./renders --alias @/=
variants-render swiftui --app . --entry Screens/Paywall.swift --files ./screen --variants ./variants --out ./renders
```

`createSwiftUIRenderer()` takes the same jobs, with `app`. Its `component` is the view type to render, built with no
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
variants-render compose --entry ui/PaywallScreen.kt --files ./screen --variants ./variants --out ./renders
```

## Known limits

- Compose: after a render times out, its JVM is stopped, and the next render's start of a fresh JVM counts
  against that render's time limit.
- Compose: `clean` stops only daemons of the Gradle Codual downloads; a daemon started through a custom
  `gradle` option is left to its idle timeout.
- SwiftUI: the screenshot is taken two frames after the screen appears, so content that animates or loads
  after appearing may be captured mid-change.
- SwiftUI: the first variant's `durationMs` includes building the app.
- SwiftUI: a screen in a package is compiled with the app's own build flags, not that package's.

## What it needs and keeps

- macOS with Xcode and an iOS simulator runtime, Node 22.12 or later, and npm.
- One iOS render host runs per cache at a time, since React Native and SwiftUI share Codual's simulators.
- The first `start()` downloads Expo Go (about 450 MB) and installs the harness's packages (about 550 MB)
  with install scripts turned off. Both are kept in `~/Library/Caches/codual-variants` (or `VARIANTS_CACHE_DIR`),
  along with the list of simulators Codual created. The builds of SwiftUI apps are kept there too.
- `stop()` shuts the simulator down but keeps it, so the next start is quick.
  `variants-render clean` deletes Codual's simulators and everything it keeps in the cache.
- Compose needs JDK 17 or later (`JAVA_HOME` or `java` on the path) and the Android SDK with the android-36
  platform (`ANDROID_HOME`, or Android Studio's default place); Codual never changes the SDK. The first
  `start()` downloads Gradle (about 130 MB) and the libraries and Robolectric jar (about 1.5 GB) into
  `harness/compose` in the same cache. `stop()` stops the render JVM and the Gradle daemon. After a crash,
  the render JVM exits when its input closes, and the daemon after 30 idle minutes.
