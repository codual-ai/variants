import { checkKeep, sectionsOf } from "@codual/variants-fingerprint";
import { describe, expect, it } from "vitest";
import { designlaneFacts } from "../src/index.js";
import { tempDir, writeFiles } from "./helpers/repo.js";

const SCREEN = "react-native:src/PriceScreen.tsx#PriceScreen";
const FILE = "src/PriceScreen.tsx";
const KEEP_TEXT = { concept: false, layout: false, look: false, text: true, journey: false };

const priceScreen = (price: string) => `import { ScrollView, Text, View } from "react-native";

export default function PriceScreen({ period }) {
  return (
    <View>
      <ScrollView>
        <Text>Go premium</Text>
        <Text>Cancel anytime</Text>
      </ScrollView>
      <View>
        <Text>
          $4.99
          ${price}
        </Text>
        <Text>Restore</Text>
      </View>
    </View>
  );
}
`;

async function priceApp() {
  const root = await tempDir();
  await writeFiles(root, {
    "package.json": JSON.stringify({ dependencies: { react: "19.1.0", "react-native": "0.81.0" } }),
    [FILE]: priceScreen("<Text> / {period}</Text>"),
  });
  return designlaneFacts.readApp(root);
}

describe("reading text as people see it", () => {
  it("leaves text on its own lines, and moved to new lines, as it shows", async () => {
    const app = await priceApp();
    const selection = { kind: "screen", screen: SCREEN } as const;
    expect(app.screenFacts(selection).strings.map((use) => use.text)).toContain("$4.99");
    const reflowed = priceScreen("<Text> / {period}</Text>").replace(
      "<Text>Restore</Text>",
      "<Text>\n  Restore\n</Text>",
    );
    const variant = await app.withChanges(new Map([[FILE, reflowed]]));
    expect(checkKeep(KEEP_TEXT, app.screenFacts(selection), variant.screenFacts(selection))).toEqual([]);
  });

  it("catches a dropped space next to {…} with Text fixed", async () => {
    const app = await priceApp();
    const selection = { kind: "screen", screen: SCREEN } as const;
    const variant = await app.withChanges(new Map([[FILE, priceScreen("<Text>/ {period}</Text>")]]));
    const violations = checkKeep(KEEP_TEXT, app.screenFacts(selection), variant.screenFacts(selection));
    expect(violations.map((violation) => violation.aspect)).toEqual(["text"]);
  });

  it("names each of the screen's sections by its part's label", async () => {
    const app = await priceApp();
    const facts = app.screenFacts({ kind: "screen", screen: SCREEN });
    const labels = app.parts(SCREEN).map((part) => part.label);
    expect(labels.length).toBeGreaterThan(1);
    expect(sectionsOf(facts.layout).map((node) => node.label)).toEqual(labels);
  });

  it("names the sections of a view the screen places, in that view's own ids", async () => {
    const root = await tempDir();
    await writeFiles(root, {
      "package.json": JSON.stringify({ dependencies: { react: "19.1.0", "react-native": "0.81.0" } }),
      "src/ShellScreen.tsx": `import { ScrollView, Text, View } from "react-native";

function Body() {
  return (
    <View>
      <ScrollView><Text>Plans</Text><Text>Yearly</Text></ScrollView>
      <View><Text>Restore</Text><Text>Terms</Text></View>
    </View>
  );
}

export default function ShellScreen() {
  return <Body />;
}
`,
    });
    const app = await designlaneFacts.readApp(root);
    const screen = "react-native:src/ShellScreen.tsx#ShellScreen";
    const labels = app.parts(screen).map((part) => part.label);
    expect(labels.length).toBeGreaterThan(1);
    const facts = app.screenFacts({ kind: "screen", screen });
    expect(sectionsOf(facts.layout).map((node) => node.label)).toEqual(labels);
  });
});
