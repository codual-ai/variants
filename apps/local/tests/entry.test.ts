import { describe, expect, it } from "vitest";
import { entryFor } from "../src/server/variant-view.js";

const screen = {
  id: "react-native:src/Home.tsx#Home",
  name: "Home",
  file: "src/Home.tsx",
  framework: "react-native",
} as const;

/** Runs an entry against a stand-in for the screen's module, as the renderer's bundler would link it. */
function picked(module: Record<string, unknown>): unknown {
  const body = entryFor(screen)
    .replace(/^import \* as screen from .*;$/m, "")
    .replace("export default", "return");
  return new Function("screen", body)(module);
}

describe("the render entry", () => {
  it("imports the screen's file and hands on its component", () => {
    expect(entryFor(screen)).toContain('import * as screen from "./src/Home";');
  });

  it("renders a default export, even one wrapped as `export default memo(Home)`", () => {
    const memoized = { type: "memo" };
    expect(picked({ default: memoized })).toBe(memoized);
  });

  it("renders the screen by its name when the file exports it by name", () => {
    const home = () => null;
    expect(picked({ Home: home, default: { other: true } })).toBe(home);
  });
});
