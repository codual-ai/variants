import { describe, expect, it } from "vitest";
import { addedDrift, variantDrift } from "../src/drift.js";
import { designlaneFacts } from "../src/index.js";
import { parentTexts } from "../src/review.js";
import { tempDir, tempRepo, writeFiles } from "./helpers/repo.js";

const FREE = { concept: false, layout: false, look: false, text: false, journey: false };
const LOOK_FIXED = { ...FREE, look: true };
const SCREEN = "react-native:src/PlansScreen.tsx#PlansScreen";
const selection = { kind: "screen", screen: SCREEN } as const;
const screen = (style: string) =>
  `import { Text, View } from "react-native";\nimport { colors, spacing } from "./theme";\n\n` +
  `export default function PlansScreen() {\n  return (\n    <View style={{ padding: spacing.md, backgroundColor: colors.background }}>\n` +
  `      <Text style={{ ${style} }}>Pick a plan</Text>\n    </View>\n  );\n}\n`;
const styles = (style: string) =>
  `import { StyleSheet } from "react-native";\nexport const styles = StyleSheet.create({ title: { ${style} } });\n`;

async function sampleApp() {
  const root = await tempDir();
  await writeFiles(root, {
    "package.json": JSON.stringify({ dependencies: { react: "19.1.0", "react-native": "0.81.0" } }),
    "src/theme.ts":
      'export const colors = { background: "#FFFFFF" };\nexport const spacing = { sm: 8, md: 16 };\n',
    "src/PlansScreen.tsx": screen("margin: 20"),
    "src/Badge.tsx":
      'import { View } from "react-native";\nexport function Badge() {\n  return <View style={{ backgroundColor: "#FEFEFE", borderColor: "#00AA11", margin: 12 }} />;\n}\n',
  });
  return designlaneFacts.readApp(root);
}

async function driftOf(files: Record<string, string>, keep = FREE) {
  const app = await sampleApp();
  const changes = new Map(Object.entries(files));
  return variantDrift(app, await app.withChanges(changes), selection, changes, keep);
}

describe("values a variant adds that the app doesn't use", () => {
  it("checks a new style file the screen imports, colors only with Colors & type fixed", async () => {
    const added = { "src/variantStyles.ts": styles('color: "#FF5A1F", margin: 13') };
    expect(await driftOf(added, LOOK_FIXED)).toEqual([
      "#FF5A1F at variantStyles.ts:2 isn't one of the app's colors; use one from tokens.",
      "Spacing 13 at variantStyles.ts:2 isn't on the app's spacing scale; use one from tokens.spacing.",
    ]);
    expect(await driftOf(added)).toEqual([
      "Spacing 13 at variantStyles.ts:2 isn't on the app's spacing scale; use one from tokens.spacing.",
    ]);
  });

  it("takes any value the app already uses as precedent, and skips hairlines, pills, clear and faded colors", async () => {
    const style =
      'color: "#00AA11", backgroundColor: "#FEFEFE", margin: 12, borderWidth: 1, borderRadius: 999, borderColor: "#FFFFFF80"';
    expect(
      await driftOf(
        { "src/variantStyles.ts": `${styles(style)}export const clear = "#FF000000";\n` },
        LOOK_FIXED,
      ),
    ).toEqual([]);
  });

  it("leaves the screen's own colors to the Fixed check, gives one reason per value, and skips files it can't read", async () => {
    const twice = {
      "src/PlansScreen.tsx": screen('color: "#FF5A1F", margin: 13, marginTop: 13'),
      "notes.md": "# 13",
    };
    expect(await driftOf(twice, LOOK_FIXED)).toEqual([
      "Spacing 13 at PlansScreen.tsx:7 isn't on the app's spacing scale; use one from tokens.spacing.",
    ]);
  });

  it("doesn't count an SF Symbol's size as text", () => {
    const text =
      'Image(\n  systemName: "xmark"\n)\n.resizable()\n.font(.system(size: 20))\nText("Hi").font(.system(size: 15))';
    const span = (start: number, line: number) => ({ file: "Plans.swift", line, start, end: start + 2 });
    const tokens = {
      framework: "swiftui" as const,
      colors: [],
      fonts: [],
      spacing: [],
      radii: [],
      typeStyles: [
        { value: { size: 20 }, span: span(text.indexOf("20"), 1) },
        { value: { size: 15 }, span: span(text.indexOf("15"), 2) },
      ],
    };
    const palette = { colors: [], typeSizes: [17], spacing: [], radii: [] };
    expect(addedDrift(palette, [{ tokens, text, colorsAndType: true, spacing: true, radii: true }])).toEqual([
      "Text size 15 at Plans.swift:2 isn't one of the app's type styles; use one from tokens.type.",
    ]);
  });
});

describe("reading the parent's files", () => {
  it("starts a new file empty, and passes on any other git failure", async () => {
    const { repo, baseCommit } = await tempRepo({ "src/Plans.tsx": "old" });
    const changes = new Map([
      ["src/Plans.tsx", "new"],
      ["src/New.tsx", "added"],
    ]);
    expect(await parentTexts(repo, baseCommit, changes)).toEqual(
      new Map([
        ["src/Plans.tsx", "old"],
        ["src/New.tsx", ""],
      ]),
    );
    await expect(parentTexts(repo, "0".repeat(40), changes)).rejects.toThrow();
  });

  it("reads a file whose name has brackets as itself, not a pattern", async () => {
    const { repo, baseCommit } = await tempRepo({ "app/post/[id].tsx": "old", "app/post/i.tsx": "other" });
    const changes = new Map([["app/post/[id].tsx", "new"]]);
    expect(await parentTexts(repo, baseCommit, changes)).toEqual(new Map([["app/post/[id].tsx", "old"]]));
  });
});
