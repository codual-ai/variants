import { describe, expect, it } from "vitest";
import { importedNames } from "../src/rn/imports.js";

const read = (source: string) =>
  Object.fromEntries(
    [...importedNames(source)].map(([specifier, names]) => [specifier, Object.fromEntries(names)]),
  );

describe("importedNames", () => {
  it("reads default, named, renamed and namespace imports", () => {
    const source = [
      `import Header, { useStore as useAppStore, Plan } from "../state/store";`,
      `import * as analytics from "analytics-kit";`,
      `analytics.track("open"); analytics.screen("paywall");`,
    ].join("\n");
    expect(read(source)).toEqual({
      "../state/store": { default: "Header", useStore: "useAppStore", Plan: "Plan" },
      "analytics-kit": { track: "track", screen: "screen" },
    });
  });

  it("reads re-exports, requires, dynamic imports and side-effect imports", () => {
    const source = [
      `export { format, parse as parseDate } from "./dates";`,
      `const { haptics } = require("native-feel");`,
      `const sounds = require("native-sounds");`,
      `const later = import("./later");`,
      `import "./polyfills";`,
    ].join("\n");
    expect(read(source)).toEqual({
      "./dates": { format: "format", parse: "parseDate" },
      "native-feel": { haptics: "haptics" },
      "native-sounds": { default: "default" },
      "./later": { default: "default" },
      "./polyfills": {},
    });
  });

  it("skips type-only imports and type-only names", () => {
    const source = [
      `import type { Plan } from "./types";`,
      `import { type Price, formatPrice } from "./price";`,
    ].join("\n");
    expect(read(source)).toEqual({ "./price": { formatPrice: "formatPrice" } });
  });

  it("ignores imports inside comments but keeps those after a URL in a string", () => {
    const source = [
      `// import { old } from "./old";`,
      `/* import { older } from "./older"; */`,
      `const link = "https://example.com"; import { used } from "./used";`,
    ].join("\n");
    expect(read(source)).toEqual({ "./used": { used: "used" } });
  });

  it("doesn't read imports written inside ordinary strings", () => {
    const source = `const label = "import font from './missing.ttf'";\nconst code = \`require("left-pad")\`;`;
    expect(read(source)).toEqual({});
  });

  it("reads a specifier with a comment or a line break between it and `from`", () => {
    const source = [
      `import { useCart } from /* the store */ "./store";`,
      `import { theme } from`,
      `  // shared tokens`,
      `  "./theme";`,
      `const icons = require( "./icons" );`,
    ].join("\n");
    expect(read(source)).toEqual({
      "./store": { useCart: "useCart" },
      "./theme": { theme: "theme" },
      "./icons": { default: "default" },
    });
  });

  it("marks a star re-export, whose names only the barrel's importers know", () => {
    expect(read(`export * from "./store";\nexport * as icons from "./icons";`)).toEqual({
      "./store": { "*": "*" },
      "./icons": { "*": "*" },
    });
  });

  it("doesn't read names from code that only looks like an import clause", () => {
    const source = `export const plans = { a, b }\nconst x = 1\nimport { real } from "./real"`;
    expect(read(source)).toEqual({ "./real": { real: "real" } });
  });

  it("stays fast on a long run of import-like text that never finishes", () => {
    const hostile = `import ${"a, ".repeat(50_000)}\n`.repeat(20) + "import {".repeat(20_000);
    const started = performance.now();
    importedNames(hostile);
    expect(performance.now() - started).toBeLessThan(1_000);
  });
});
