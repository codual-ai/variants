import { describe, expect, it } from "vitest";
import { readableScreenName, readableScreenNames } from "../src/screen-name.js";

describe("readableScreenName", () => {
  it("reads a code name as words, without its class prefix or its kind", () => {
    expect(readableScreenName("WMFSurveyView")).toBe("Survey");
    expect(readableScreenName("HabitListScreen")).toBe("Habit list");
    expect(readableScreenName("ArticleViewController")).toBe("Article");
    expect(readableScreenName("SettingsScreen")).toBe("Settings");
  });

  it("keeps a name that already reads as words, or one that is only its kind", () => {
    expect(readableScreenName("Habit list")).toBe("Habit list");
    expect(readableScreenName("Paywall")).toBe("Paywall");
    expect(readableScreenName("View")).toBe("View");
  });

  it("keeps the code names of screens that would read the same", () => {
    const names = readableScreenNames([
      { id: "a", name: "PDFReaderView" },
      { id: "b", name: "ReaderView" },
      { id: "c", name: "SettingsScreen" },
    ]);
    expect([...names.values()]).toEqual(["PDFReaderView", "ReaderView", "Settings"]);
  });

  it("shows a host's names as they are, and the code name of another that would read the same", () => {
    const names = readableScreenNames([
      { id: "a", name: "HomeFeedView", givenName: "Reader" },
      { id: "b", name: "ReaderView" },
      { id: "c", name: "SettingsScreen", givenName: "SettingsView" },
    ]);
    expect([...names.values()]).toEqual(["Reader", "ReaderView", "SettingsView"]);
  });
});
