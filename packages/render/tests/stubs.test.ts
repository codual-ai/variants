import { describe, expect, it } from "vitest";
import { entryModule, signalModule } from "../src/rn/generated.js";
import { packageStubFiles, planStubs, stubFileName, stubModule } from "../src/rn/stubs.js";
import { acmeHabitsJob } from "./helpers/acme-habits.js";

const PROVIDED = new Set(["react", "react-native", "react-native-safe-area-context"]);
const plan = (sources: Record<string, string>, aliases: Record<string, string> = {}) =>
  planStubs({ sources: Object.entries(sources), aliases, provided: PROVIDED });

describe("planStubs", () => {
  it("stubs the sample paywall's navigation package and missing state module, and nothing it carries", async () => {
    const job = await acmeHabitsJob();
    const sources = [
      ...Object.entries(job.files),
      ...job.variants.flatMap((variant) => Object.entries(variant.files)),
    ];
    const stubs = planStubs({ sources, aliases: job.aliases ?? {}, provided: PROVIDED });
    expect([...stubs.packages.keys()]).toEqual(["@react-navigation/native"]);
    expect(stubs.packages.get("@react-navigation/native")).toContain(`export { stub0 as useNavigation };`);
    expect([...stubs.screenFiles.keys()]).toEqual(["state/subscription.js"]);
    expect(stubs.screenFiles.get("state/subscription.js")).toContain(`as useSubscription`);
  });

  it("finds files the way React Native on iOS does: platform files, extensions and index files", () => {
    const stubs = plan({
      "screens/Home.tsx": `import { Card } from "../ui/Card"; import { theme } from "../theme"; import web from "./Web";`,
      "ui/Card.ios.tsx": "",
      "theme/index.ts": "",
      "screens/Web.web.tsx": "",
    });
    expect([...stubs.screenFiles.keys()]).toEqual(["screens/Web.js"]);
  });

  it("resolves the longest matching alias", () => {
    const stubs = plan(
      {
        "src/screens/Home.tsx": `import { Card } from "@/ui/Card"; import { icon } from "@/ui-kit/icons";`,
        "src/ui/Card.tsx": "",
      },
      { "@/": "src/", "@/ui-kit/": "kit/" },
    );
    expect([...stubs.screenFiles.keys()]).toEqual(["kit/icons.js"]);
  });

  it("merges the names every importer uses", () => {
    const stubs = plan({
      "a.tsx": `import { useCart } from "store-kit";`,
      "b.tsx": `import Cart, { useCart, clearCart } from "store-kit";`,
    });
    const text = stubs.packages.get("store-kit") ?? "";
    expect(text).toContain(`export default fake("Cart");`);
    expect(text.match(/ as \w+ };/g)).toEqual([" as clearCart };", " as useCart };"]);
  });

  it("gives a stub the names importers read through a barrel's star re-export", () => {
    const stubs = plan({
      "screens/Cart.tsx": `import { useCart, CartBadge } from "../state";`,
      "state/index.ts": `export * from "./store";`,
    });
    const text = stubs.screenFiles.get("state/store.js");
    expect(text).toContain(" as useCart };");
    expect(text).toContain(" as CartBadge };");
  });

  it("leaves provided packages and their subpaths alone", () => {
    const stubs = plan({
      "a.tsx": `import { View } from "react-native"; import x from "react-native/Libraries/x";`,
    });
    expect(stubs.packages.size).toBe(0);
  });

  it("puts a placeholder PNG where a missing image is imported, and refuses other missing assets", () => {
    const stubs = plan({ "a.tsx": `const logo = require("./logo.png");` });
    const png = stubs.screenFiles.get("logo.png");
    expect(png).toBeInstanceOf(Uint8Array);
    expect(
      Buffer.from(png ?? "")
        .subarray(1, 4)
        .toString(),
    ).toBe("PNG");
    expect(() => plan({ "a.tsx": `import font from "./Brand.ttf";` })).toThrow(/can't be stubbed/);
  });

  it("refuses an import that climbs out of the screen's files", () => {
    expect(() => plan({ "screens/a.tsx": `import x from "../../outside";` })).toThrow(
      /outside the screen's files/,
    );
  });

  it("ignores files that aren't code", () => {
    expect(plan({ "notes.md": `import x from "anything";` }).packages.size).toBe(0);
  });
});

describe("stub modules", () => {
  it("names the default export after its local binding and keeps reserved words valid", () => {
    const text = stubModule(
      new Map([
        ["default", "Header"],
        ["delete", "remove"],
      ]),
    );
    expect(text).toContain(`export default fake("Header");`);
    expect(text).toContain(`export { stub0 as delete };`);
  });

  it("gives every package its own readable file name", () => {
    expect(stubFileName("@react-navigation/native")).toMatch(/^react-navigation-native-[0-9a-f]{8}\.js$/);
    expect(stubFileName("a/b")).not.toBe(stubFileName("a-b"));
    const files = packageStubFiles({ screenFiles: new Map(), packages: new Map([["a/b", "x"]]) });
    expect([...files.values()]).toEqual(["x"]);
  });
});

describe("generated modules", () => {
  it("quotes paths and ids, so neither can inject code", () => {
    const evil = `a"; process.exit(); "`;
    expect(entryModule(evil, "default")).toContain(JSON.stringify(`../screen/${evil}`));
    expect(signalModule(evil, "http://127.0.0.1:1/signal")).toContain(`RENDER_ID = ${JSON.stringify(evil)};`);
  });
});
