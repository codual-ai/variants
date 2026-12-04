import type { Platform, Variant } from "@codual/variants-core/browser";
import type { VariantDetails } from "./types.js";

/**
 * Where a variant's preview is on one platform, as the card and the phone both say it: still being written, waiting
 * its turn, being drawn, held up by another Codual window, failed, or ready.
 */
export type PreviewStatus =
  | { readonly kind: "drafting" }
  | { readonly kind: "waiting"; readonly position: number }
  | { readonly kind: "drawing"; readonly startedAt: number }
  | { readonly kind: "blocked"; readonly reason: string }
  | {
      readonly kind: "failed";
      readonly reason: string;
      readonly crash?: string | undefined;
      readonly canLoadAgain: boolean;
    }
  | { readonly kind: "ready" };

export type PlatformState = "ready" | "rendering";

/** After this long, a preview being drawn says it is taking longer than usual. */
export const SLOW_PREVIEW_SECONDS = 120;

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

/**
 * The variant's preview status on `platform`. A ready variant with no real picture whose source says nothing about
 * it waits its turn: it is never shown as busy without the source saying so.
 */
export function previewStatus(
  variant: Variant,
  details: VariantDetails | undefined,
  platform: Platform,
): PreviewStatus {
  if (variant.status.state === "drafting") return { kind: "drafting" };
  if (platformState(details, platform) === "ready") return { kind: "ready" };
  const preview = details?.preview;
  switch (preview?.phase) {
    case "waiting":
      return { kind: "waiting", position: preview.position };
    case "drawing":
      return { kind: "drawing", startedAt: preview.startedAt };
    case "blocked":
      return { kind: "blocked", reason: preview.reason };
    case "failed":
      return {
        kind: "failed",
        reason: preview.reason,
        crash: preview.crash,
        canLoadAgain: preview.canLoadAgain === true,
      };
    default:
      return { kind: "waiting", position: 1 };
  }
}

/** Whether a status means something is still happening, so a spinner shows. */
export const isBusy = (status: PreviewStatus) => status.kind === "drafting" || status.kind === "drawing";

export function platformState(details: VariantDetails | undefined, platform: Platform): PlatformState {
  const screens = details?.screens[platform] ?? [];
  const isReal = screens.length > 0 && screens.every((screen) => screen.image?.kind === "real");
  return isReal ? "ready" : "rendering";
}

/** Whether the variant has a real picture to show on `platform`. */
export const hasPicture = (details: VariantDetails | undefined, platform: Platform) =>
  platformState(details, platform) === "ready";

export function canPreview(variant: Variant): boolean {
  return variant.status.state !== "drafting";
}

/** A variant the agent couldn't get working; the workspace leaves it out and only counts it. */
export function isSkipped(variant: Variant): boolean {
  return variant.status.state === "rejected" || variant.status.state === "failed";
}
