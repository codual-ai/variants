import { checkKeep, screenFactsSchema } from "@codual/variants-fingerprint";
import { describe, expect, it } from "vitest";
import { screenCode } from "../src/facts.js";
import { designlaneFacts } from "../src/index.js";
import { tempDir, writeFiles } from "./helpers/repo.js";

const SCREEN = "react-native:src/PlansScreen.tsx#PlansScreen";
const PLANS_SCREEN = `import { FlatList, Pressable, Text, View } from "react-native";
import { colors } from "./theme";

export default function PlansScreen() {
  return (
    <View style={{ padding: 24, backgroundColor: colors.background }}>
      <Text style={{ fontSize: 28, color: colors.text }}>Pick a plan</Text>
      <FlatList data={[]} renderItem={() => <Text>Plan</Text>} />
      <Pressable><Text>Continue</Text></Pressable>
    </View>
  );
}
`;

async function sampleApp() {
  const root = await tempDir();
  await writeFiles(root, {
    "package.json": JSON.stringify({ dependencies: { react: "19.1.0", "react-native": "0.81.0" } }),
    "src/theme.ts": [
      'export const colors = { background: "#FFFFFF", text: "#111111" };',
      'export const type = { title: { fontSize: 28, fontWeight: "700" }, body: { fontSize: 16 } };\n',
    ].join("\n"),
    "src/PlansScreen.tsx": PLANS_SCREEN,
  });
  return designlaneFacts.readApp(root);
}

describe("reading an app with Designlane", () => {
  it("lists the screens and their parts", async () => {
    const app = await sampleApp();
    expect(app.screens()).toEqual([
      { id: SCREEN, name: "PlansScreen", file: "src/PlansScreen.tsx", framework: "react-native" },
    ]);
    expect(app.parts(SCREEN).map((part) => part.label)).toEqual(["Pick a plan", "Plan", "Continue"]);
  });

  it("lets a variant change only the screen's own code, not the theme it imports", async () => {
    const app = await sampleApp();
    const selection = { kind: "screen", screen: SCREEN } as const;
    expect(app.filesFor(selection).map((file) => file.file)).toEqual(["src/PlansScreen.tsx", "src/theme.ts"]);
    expect(screenCode(app, selection)).toEqual(["src/PlansScreen.tsx"]);
    const facts = screenFactsSchema.parse(app.screenFacts(selection));
    expect(facts.strings.map((use) => use.text)).toEqual(["Pick a plan", "Plan", "Continue"]);
    expect(facts.tokens.colors.map((use) => use.value)).toEqual(["#ffffff", "#111111"]);
    expect(facts.layout.id).toBe("");
  });

  it("gives the agent the app's named colors and type styles, not values written in place", async () => {
    const app = await sampleApp();
    expect(app.tokens({ kind: "screen", screen: SCREEN })).toEqual({
      colors: { "colors.background": "#ffffff", "colors.text": "#111111" },
      type: { "type.title": "28 bold", "type.body": "16" },
    });
  });

  it("keeps a style changed where it's used apart from the style it changes", async () => {
    const root = await tempDir();
    await writeFiles(root, {
      "Theme.swift": 'import SwiftUI\nextension Font { static let brand = Font.custom("Inter", size: 17) }\n',
      "PlansView.swift": [
        "import SwiftUI",
        "struct PlansView: View {",
        '  var body: some View { VStack { Text("A").font(.brand); Text("B").font(.brand.bold()) } }',
        "}\n",
      ].join("\n"),
    });
    const app = await designlaneFacts.readApp(root);
    expect(app.tokens({ kind: "screen", screen: "swiftui:PlansView.swift#PlansView" }).type).toEqual({
      "Font.brand": "Inter 17 regular",
      "Font.brand (brand bold)": "Inter 17 bold",
    });
  });

  it("reads a variant's files without changing the app", async () => {
    const app = await sampleApp();
    const selection = { kind: "screen", screen: SCREEN } as const;
    const changed = PLANS_SCREEN.replace("Pick a plan", "Choose your plan");
    const variant = await app.withChanges(new Map([["src/PlansScreen.tsx", changed]]));
    expect(variant.screenFacts(selection).strings[0]?.text).toBe("Choose your plan");
    expect(app.screenFacts(selection).strings[0]?.text).toBe("Pick a plan");
  });

  it("refuses a flow for now, with a reason", async () => {
    const app = await sampleApp();
    expect(() => app.screenFacts({ kind: "flow", screens: [SCREEN, SCREEN] })).toThrow(
      "flows aren't read yet",
    );
  });

  it("counts a change around a placed view, and inside it, as a layout change", async () => {
    const root = await tempDir();
    const wrapped = (
      outer: string,
      inner: string,
    ) => `import { ${outer}, ${inner}, Text } from "react-native";

function Content() {
  return (
    <${inner}>
      <Text>Pick a plan</Text>
      <Text>Continue</Text>
    </${inner}>
  );
}

export default function WrapScreen() {
  return (
    <${outer}>
      <Content />
    </${outer}>
  );
}
`;
    await writeFiles(root, {
      "package.json": JSON.stringify({ dependencies: { react: "19.1.0", "react-native": "0.81.0" } }),
      "src/WrapScreen.tsx": wrapped("View", "View"),
    });
    const app = await designlaneFacts.readApp(root);
    const selection = { kind: "screen", screen: "react-native:src/WrapScreen.tsx#WrapScreen" } as const;
    const keepLayout = { concept: false, layout: true, look: false, text: false, journey: false };
    const base = app.screenFacts(selection);
    for (const [outer, inner] of [
      ["ScrollView", "View"],
      ["View", "ScrollView"],
    ] as const) {
      const variant = await app.withChanges(new Map([["src/WrapScreen.tsx", wrapped(outer, inner)]]));
      const violations = checkKeep(keepLayout, base, variant.screenFacts(selection));
      expect(violations.map((violation) => violation.aspect)).toEqual(["layout"]);
    }
  });

  it("counts a change in a placed view that wraps what the screen hands it", async () => {
    const root = await tempDir();
    const shelled = (container: string) => `import { ${container}, Text } from "react-native";

function Shell({ children }) {
  return <${container}><Text>Title</Text>{children}</${container}>;
}

export default function ShellScreen() {
  return (
    <Shell>
      <Text>Hello</Text>
      <Text>World</Text>
    </Shell>
  );
}
`;
    await writeFiles(root, {
      "package.json": JSON.stringify({ dependencies: { react: "19.1.0", "react-native": "0.81.0" } }),
      "src/ShellScreen.tsx": shelled("View"),
    });
    const app = await designlaneFacts.readApp(root);
    const selection = { kind: "screen", screen: "react-native:src/ShellScreen.tsx#ShellScreen" } as const;
    const variant = await app.withChanges(new Map([["src/ShellScreen.tsx", shelled("ScrollView")]]));
    const keepLayout = { concept: false, layout: true, look: false, text: false, journey: false };
    const violations = checkKeep(keepLayout, app.screenFacts(selection), variant.screenFacts(selection));
    expect(violations.map((violation) => violation.aspect)).toEqual(["layout"]);
  });
});
