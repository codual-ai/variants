import type { Platform, Variant } from "@codual/variants-core/browser";
import type { VariantDetails } from "./types.js";

/** Where a variant is: drafted, checked, rendered on every platform, or set aside with a reason. */
export type VariantState =
  | { readonly state: "drafting" }
  | { readonly state: "rendering"; readonly platform: Platform }
  | { readonly state: "ready" }
  | { readonly state: "rejected" | "failed"; readonly reason: string };

export type PlatformState = "ready" | "rendering";

export const PLATFORM_LABELS: Readonly<Record<Platform, string>> = {
  ios: "iOS",
  android: "Android",
  "react-native": "React Native",
};

export const RENDERERS: Readonly<Record<Platform, string>> = {
  ios: "iOS simulator",
  android: "Android, no emulator",
  "react-native": "iOS simulator",
};

export function variantState(variant: Variant, details: VariantDetails | undefined): VariantState {
  const { status } = variant;
  if (status.state === "drafting" || status.state === "rejected" || status.state === "failed") return status;
  const waiting = variant.platforms.find((platform) => platformState(details, platform) !== "ready");
  return waiting === undefined ? { state: "ready" } : { state: "rendering", platform: waiting };
}

export function platformState(details: VariantDetails | undefined, platform: Platform): PlatformState {
  const screens = details?.screens[platform] ?? [];
  const isReal = screens.length > 0 && screens.every((screen) => screen.image?.kind === "real");
  return isReal ? "ready" : "rendering";
}

export function canPreview(variant: Variant): boolean {
  return variant.status.state !== "drafting";
}

/** A variant the agent couldn't get working; the workspace leaves it out and only counts it. */
export function isSkipped(variant: Variant): boolean {
  return variant.status.state === "rejected" || variant.status.state === "failed";
}
