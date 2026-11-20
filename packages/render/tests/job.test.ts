import { describe, expect, it } from "vitest";
import { parseJob } from "../src/job.js";

const job = (changes: Record<string, unknown> = {}) => ({
  entry: "screens/Paywall.tsx",
  files: { "screens/Paywall.tsx": "export default function Paywall() { return null; }" },
  variants: [{ id: "compact", files: {} }],
  device: "iPhone 16",
  appearance: "light",
  ...changes,
});

describe("parseJob", () => {
  it("accepts a job and fills in the default export and no aliases", () => {
    const parsed = parseJob(job());
    expect(parsed.component).toBe("default");
    expect(parsed.aliases).toEqual({});
  });

  it.each([
    "/etc/hosts",
    "../outside.ts",
    "screens/../../outside.ts",
    "./screens/a.ts",
    "screens\\a.ts",
    "a//b.ts",
    "",
    ".babelrc",
    "screens/.env",
  ])("refuses the file path %j", (rel) => {
    expect(() => parseJob(job({ files: { [rel]: "", "screens/Paywall.tsx": "" } }))).toThrow(
      /file paths are relative/,
    );
  });

  it("refuses a variant file that climbs out of the screen's files", () => {
    expect(() => parseJob(job({ variants: [{ id: "a", files: { "../a.ts": "" } }] }))).toThrow(
      /file paths are relative/,
    );
  });

  it("refuses an entry that isn't among the files, including inherited object keys", () => {
    expect(() => parseJob(job({ entry: "screens/Other.tsx" }))).toThrow(/not among the files/);
    expect(() => parseJob(job({ entry: "constructor" }))).toThrow(/not among the files/);
  });

  it("refuses variants that repeat an id or use one that isn't file-name safe", () => {
    const twice = [
      { id: "a", files: {} },
      { id: "a", files: {} },
    ];
    expect(() => parseJob(job({ variants: twice }))).toThrow(/appears twice/);
    expect(() => parseJob(job({ variants: [{ id: "../a", files: {} }] }))).toThrow(/Variant ids/);
    expect(() => parseJob(job({ variants: [] }))).toThrow();
  });

  it("refuses alias folders outside the files", () => {
    expect(() => parseJob(job({ aliases: { "@/": "../src/" } }))).toThrow(/Alias folders/);
    expect(() => parseJob(job({ aliases: { "@/": "src" } }))).toThrow(/Alias folders/);
    expect(parseJob(job({ aliases: { "@/": "src/", "#/": "" } })).aliases).toEqual({
      "@/": "src/",
      "#/": "",
    });
  });

  it("lists every problem in one error", () => {
    expect(() => parseJob(job({ appearance: "sepia", device: "" }))).toThrow(/device: .*; appearance: /);
  });

  it("refuses paths that differ only by case, which name one file on macOS", () => {
    const files = { "screens/Paywall.tsx": "", "screens/paywall.tsx": "" };
    expect(() => parseJob(job({ files }))).toThrow(/differ only by case/);
    const variants = [{ id: "a", files: { "Screens/Paywall.tsx": "" } }];
    expect(() => parseJob(job({ variants }))).toThrow(/differ only by case/);
    expect(
      parseJob(job({ variants: [{ id: "a", files: { "screens/Paywall.tsx": "changed" } }] })),
    ).toBeTruthy();
  });
});
