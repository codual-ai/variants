import { describe, expect, it } from "vitest";
import { addedAccessibility } from "../src/accessibility.js";

const FILE = "src/Paywall.tsx";
const close = (onPress = "{() => close()}", label = "") =>
  `<Pressable onPress=${onPress}${label}>\n  <Ionicons name="close" />\n</Pressable>`;
const RN_UNLABELED =
  "An icon-only button at Paywall.tsx:2 has no label for screen readers; add accessibilityLabel saying what it does.";

const added = (parent: string, variant: string, framework: "react-native" | "swiftui" = "react-native") =>
  addedAccessibility(framework, new Map([[FILE, parent]]), new Map([[FILE, variant]]));

describe("accessibility a variant adds", () => {
  it("rejects a new icon-only button with no label, whatever its props hold", () => {
    expect(added("<View />", `<View />\n${close()}`)).toEqual([RN_UNLABELED]);
    expect(added("<View />", `<View />\n${close(undefined, ' accessibilityLabel="Close"')}`)).toEqual([]);
    const withText =
      '<Pressable onPress={() => close()}>\n  <Ionicons name="close" />\n  <Text>Close</Text>\n</Pressable>';
    expect(added("<View />", withText)).toEqual([]);
  });

  it("checks a new file against nothing, and never counts what the parent has, wherever it moves", () => {
    expect(addedAccessibility("react-native", new Map(), new Map([[FILE, `<View />\n${close()}`]]))).toEqual([
      RN_UNLABELED,
    ]);
    const unscaled = "<Text allowFontScaling={false}>Pro</Text>";
    expect(
      added(`${close("{close}")}\n${unscaled}`, `<View />\n\n${unscaled}\n${close("{dismiss}")}`),
    ).toEqual([]);
    expect(added(close(), `${close()}\n${unscaled}`)).toEqual([
      "Text at Paywall.tsx:4 turns off font scaling; use maxFontSizeMultiplier to cap it instead.",
    ]);
  });

  it("finds SwiftUI icon-only buttons in each form, and only fixed sizes on text", () => {
    const icon = 'Image(systemName: "xmark")';
    const variant = [
      `Button(action: { dismiss() }) { ${icon} }`,
      `Button { dismiss() } label: { ${icon}.font(.system(size: 20)) }`,
      `Button { dismiss() } label: { ${icon} }.accessibilityLabel("Close")`,
      `Button { dismiss() } label: { HStack { ${icon}; Text("Close") } }`,
      'Text("Pro").font(.system(size: 15))',
      'Text("Pro").font(.custom("Inter", size: 15, relativeTo: .body))',
    ].join("\n");
    expect(added("", variant, "swiftui")).toEqual([
      "An icon-only button at Paywall.tsx:1 has no label for VoiceOver; add .accessibilityLabel saying what it does.",
      "An icon-only button at Paywall.tsx:2 has no label for VoiceOver; add .accessibilityLabel saying what it does.",
      "Text at Paywall.tsx:5 has a fixed size that won't grow with Dynamic Type; use one of the app's type styles.",
    ]);
  });

  it("leaves Dynamic Type sizes, icons and resized icons alone, and reads any spacing around null", () => {
    const scaled = '@ScaledMetric(relativeTo: .body) var size = 15\nText("Pro").font(.system(size: size))';
    expect(added("", scaled, "swiftui")).toEqual([]);
    expect(added("", '<Ionicons name="close" allowFontScaling={false} />')).toEqual([]);
    const sized = (size: number) =>
      `<Pressable onPress={close}>\n  <Ionicons name="close" size={${size}} color="#000" />\n</Pressable>`;
    expect(added(sized(20), sized(28))).toEqual([]);
    const compose =
      "IconButton(onClick = { close() }) { Icon(Icons.Default.Close, contentDescription =  null) }";
    expect(addedAccessibility("compose", new Map(), new Map([[FILE, compose]]))).toEqual([
      "An icon button at Paywall.tsx:1 has no label for TalkBack; give its Icon a contentDescription saying what it does.",
    ]);
  });
});
