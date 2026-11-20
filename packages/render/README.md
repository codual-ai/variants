# @variance/render

Renders variants of a screen from their real code and returns a PNG of each. Variance never builds or runs
your app: it copies the screen and the design-system files it needs into its own small harness project, stubs
what only the app has (navigation, state, native modules, network), and renders there.

React Native is the first platform. It renders on iOS, on a simulator Variance creates for itself.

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
```

## What it needs and keeps

- macOS with Xcode and an iOS simulator runtime, Node 22.12 or later, and npm.
- The first `start()` downloads Expo Go (about 450 MB) and installs the harness's packages (about 550 MB)
  with install scripts turned off. Both are kept in `~/Library/Caches/variance` (or `VARIANCE_CACHE_DIR`),
  along with the list of simulators Variance created.
- `stop()` shuts the simulator down but keeps it, so the next start is quick.
  `variance-render clean` deletes Variance's simulators and everything it keeps in the cache.
