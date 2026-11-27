import { checkKeep } from "@codual/variants-fingerprint";
import type { AppView } from "designlane/read";
import { describe, expect, it, vi } from "vitest";
import { designlaneFacts, unreadableLayoutMessage } from "../src/index.js";
import { tempDir, writeFiles } from "./helpers/repo.js";

const STOPPED_AT = { file: "src/FeedScreen.tsx", line: 5, start: 60, end: 60 };

// Designlane as it reads a screen it can't lay out: everything else still read, but no layout and no parts.
vi.mock("designlane/read", async (importOriginal) => {
  const real = await importOriginal<typeof import("designlane/read")>();
  const unread = (view: AppView): AppView =>
    Object.assign(Object.create(view) as AppView, {
      layoutOf: () => undefined,
      screenParts: () => undefined,
      layoutIssues: (screen: string) => ({
        screen,
        unreadable: { reason: "parse-error", view: screen, span: STOPPED_AT },
        issues: [],
      }),
      withChanges: async (changes: Readonly<Record<string, string | null>>) =>
        unread(await view.withChanges(changes)),
    });
  return { ...real, readApp: async (root: string) => unread(await real.readApp(root)) };
});

const SCREEN = "react-native:src/FeedScreen.tsx#FeedScreen";
const FEED = `import { Text, View } from "react-native";

export default function FeedScreen() {
  return (
    <View>
      <Text>Your feed</Text>
    </View>
  );
}
`;
const selection = { kind: "screen", screen: SCREEN } as const;
const KEEP_LAYOUT = { concept: false, layout: true, look: false, text: false, journey: false };

async function feedApp() {
  const root = await tempDir();
  await writeFiles(root, {
    "package.json": JSON.stringify({ dependencies: { react: "19.1.0", "react-native": "0.81.0" } }),
    "src/FeedScreen.tsx": FEED,
  });
  return designlaneFacts.readApp(root);
}

describe("a screen whose layout Designlane can't read", () => {
  it("is still read, as one whole with no sections", async () => {
    const app = await feedApp();
    expect(app.parts(SCREEN)).toEqual([]);
    expect(app.screenFacts(selection).strings.map((use) => use.text)).toEqual(["Your feed"]);
  });

  it("leaves the layout unchecked, and still checks the text", async () => {
    const app = await feedApp();
    const base = app.screenFacts(selection);
    expect(base.layoutUnavailable).toEqual(STOPPED_AT);
    expect(unreadableLayoutMessage(STOPPED_AT)).toBe(
      "Codual can't read this screen's layout yet (FeedScreen.tsx line 5)",
    );
    const reworded = await app.withChanges(
      new Map([
        [
          "src/FeedScreen.tsx",
          FEED.replace("Your feed", "Today").replace("<View>", "<View style={{ padding: 8 }}>"),
        ],
      ]),
    );
    const variant = reworded.screenFacts(selection);
    expect(checkKeep(KEEP_LAYOUT, base, variant)).toEqual([]);
    const keepText = { ...KEEP_LAYOUT, text: true };
    expect(checkKeep(keepText, base, variant).map((violation) => violation.aspect)).toEqual(["text"]);
  });
});
