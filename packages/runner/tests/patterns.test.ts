import { describe, expect, it } from "vitest";
import { patternLibrary } from "../src/index.js";

const screen = (name: string, file = `src/${name}.tsx`) => ({
  id: name,
  name,
  file,
  framework: "swiftui" as const,
});
const names = async (name: string, file?: string) =>
  (await patternLibrary.examplesFor(screen(name, file))).map((example) =>
    example.slice(0, example.indexOf(".")),
  );

describe("the pattern library", () => {
  it("offers the patterns for the screen's kind, by words in its name or file name", async () => {
    expect(await names("PaywallView")).toEqual(["Plan comparison", "Trial timeline"]);
    expect(await names("StepOne", "src/screens/onboarding-step.swift")).toEqual([
      "Progress steps",
      "Permission priming",
    ]);
    expect(await names("AppSettings")).toEqual(["Grouped settings"]);
  });

  it("offers none for a screen of another kind, even when a word hides inside its name", async () => {
    for (const name of ["GameTable", "FeedbackScreen", "BorderEditor", "RecorderScreen", "CreateAccount"]) {
      expect(await names(name, `src/home/${name}.tsx`)).toEqual([]);
    }
  });
});
