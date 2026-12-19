import type { Platform, Variant } from "@codual/variants-core/browser";
import type { PreviewStep, SelfFix, VariantDetails } from "./types.js";

/**
 * Where a variant's preview is on one platform, as the card and the phone both say it: still being written, waiting
 * its turn, being drawn, waiting for its sample data, held up by another Codual window, being fixed by the agent,
 * failed, or ready. A failed one has the tool's own words as `error`, and whose code is at fault as `brokenIn`; one
 * the agent gave up on, or that stopped working, says which in `fix`.
 */
export type PreviewStatus =
  | { readonly kind: "drafting" }
  | { readonly kind: "waiting"; readonly position: number; readonly step?: PreviewStep | undefined }
  | { readonly kind: "drawing"; readonly startedAt: number; readonly step?: PreviewStep | undefined }
  | { readonly kind: "writing"; readonly step?: PreviewStep | undefined }
  | { readonly kind: "blocked"; readonly reason: string }
  | { readonly kind: "fixing"; readonly error: string }
  | {
      readonly kind: "failed";
      readonly reason: string;
      readonly error?: string | undefined;
      readonly brokenIn?: "design" | "app" | undefined;
      readonly canLoadAgain: boolean;
      readonly fix?: BrokenKind | undefined;
    }
  | { readonly kind: "ready" };

type BrokenKind = Extract<SelfFix, { kind: "gaveUp" | "stoppedWorking" }>["kind"];

const brokenKind = (selfFix: SelfFix | undefined): BrokenKind | undefined =>
  selfFix?.kind === "gaveUp" || selfFix?.kind === "stoppedWorking" ? selfFix.kind : undefined;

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
  if (details?.selfFix?.kind === "fixing") return { kind: "fixing", error: details.selfFix.error };
  if (platformState(details, platform) === "ready") return { kind: "ready" };
  const preview = details?.preview;
  switch (preview?.phase) {
    case "waiting":
      return { kind: "waiting", position: preview.position, step: preview.step };
    case "drawing":
      return { kind: "drawing", startedAt: preview.startedAt, step: preview.step };
    case "writing":
      return { kind: "writing", step: preview.step };
    case "blocked":
      return { kind: "blocked", reason: preview.reason };
    case "failed":
      return {
        kind: "failed",
        reason: preview.reason,
        error: preview.error,
        brokenIn: preview.brokenIn,
        canLoadAgain: preview.canLoadAgain === true,
        fix: brokenKind(details?.selfFix),
      };
    default:
      return { kind: "waiting", position: 1 };
  }
}

/** Whether there's no preview because the user's own app is broken, which is said with Rebuild app beside it. */
export const isAppBroken = (status: PreviewStatus) => status.kind === "failed" && status.brokenIn === "app";

/** Whether a status means something is still happening, so a spinner shows. */
export const isBusy = (status: PreviewStatus) =>
  status.kind === "drafting" ||
  status.kind === "drawing" ||
  status.kind === "writing" ||
  status.kind === "fixing";

export function platformState(details: VariantDetails | undefined, platform: Platform): PlatformState {
  const screens = details?.screens[platform] ?? [];
  const isReal = screens.length > 0 && screens.every((screen) => screen.image !== null);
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
