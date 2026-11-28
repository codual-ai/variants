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
    expect(await names("PaywallView")).toEqual(["Plan picker", "Trial timeline", "Locked-feature sheet"]);
    expect(await names("StepOne", "src/screens/onboarding-step.swift")).toEqual([
      "Promise screen",
      "One question per screen",
      "Permission primer",
    ]);
    expect(await names("AppSettings")).toEqual([
      "Grouped settings list",
      "Settings detail page",
      "Delete account confirmation",
    ]);
    expect(await names("SignInScreen")).toEqual(["Provider stack", "Identifier first", "Phone and code"]);
  });

  it("tells kinds apart by their words", async () => {
    const first = async (name: string) => (await names(name))[0];
    expect(await first("LoginView")).toBe("Provider stack");
    expect(await first("HomeFeed")).toBe("Post feed");
    expect(await first("ExploreScreen")).toBe("Focused search with recents");
    expect(await first("AccountScreen")).toBe("Social profile with content tabs");
    expect(await first("EmptyFavorites")).toBe("Start here");
    expect(await first("BasketScreen")).toBe("Single-store bag");
    expect(await first("ProductDetailScreen")).toBe("Gallery-first product page");
    expect(await first("ChatListScreen")).toBe("Bubble conversation");
    expect(await first("MessagesScreen")).toBe("Bubble conversation");
    expect(await first("NotificationsScreen")).toBe("Activity list by time");
    expect(await first("OTPScreen")).toBe("Provider stack");
    expect(await first("ForgotPassword")).toBe("Provider stack");
    expect(await first("DMView")).toBe("Bubble conversation");
    expect(await first("MessageDetailScreen")).toBe("Bubble conversation");
    expect(await first("ItemDetailView")).toBe("Gallery-first product page");
  });

  it("gives a phrase to the kind it names first", async () => {
    expect(await names("CreateAccount")).toEqual(["Provider stack", "Identifier first", "Phone and code"]);
    expect(await names("DeleteAccountScreen")).toContain("Delete account confirmation");
    expect(await names("DeleteAccountScreen")).not.toContain("Account hub");
    expect(await names("DeleteMyAccount")).toContain("Delete account confirmation");
    for (const name of ["NotificationSettings", "NotificationsSettingsScreen"]) {
      expect(await names(name)).toEqual(await names("AppSettings"));
    }
  });

  it("keeps product patterns for products, not for any detail or item", async () => {
    for (const name of [
      "SettingsDetailView",
      "AccountDetailsView",
      "PaymentDetailsScreen",
      "OrderDetailScreen",
      "MessageDetailScreen",
      "ItemListScreen",
      "ItemCell",
    ]) {
      expect(await names(name)).not.toContain("Gallery-first product page");
    }
  });

  it("offers none for a screen of another kind, even when a word hides inside its name", async () => {
    for (const name of [
      "GameTable",
      "FeedbackScreen",
      "BorderEditor",
      "RecorderScreen",
      "MainActivity",
      "AlertDialog",
      "ErrorBoundary",
    ]) {
      expect(await names(name, `src/home/${name}.tsx`)).toEqual([]);
    }
  });
});
