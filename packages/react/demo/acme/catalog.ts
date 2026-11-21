import type { Platform } from "@variance/core/browser";
import type { AppScreen, PreviewScreen, VariantDetails } from "../../src/index.js";
import { mockScreen } from "./mock-paywall.js";

/** A finished design of the paywall that the demo can show, with the agent's words for it. */
export interface Design {
  readonly id: string;
  readonly name: string;
  readonly summary: string;
  readonly isHero: boolean;
  /** A platform whose real render lags far behind the others. */
  readonly slowPlatform?: Platform;
  /** Seconds from the ask until it is ready. */
  readonly seconds: number;
}

export const ORIGINAL: Design = {
  id: "current",
  name: "Current",
  summary: "the paywall as it is in the code",
  isHero: false,
  seconds: 0,
};

export const LAYOUTS: readonly Design[] = [
  {
    id: "imgtop",
    name: "Image on top",
    summary: "big photo header, benefits in one row",
    isHero: true,
    seconds: 14,
  },
  { id: "tiles", name: "Benefit tiles", summary: "benefits as a 2×2 grid", isHero: false, seconds: 17 },
  { id: "compare", name: "Compare plans", summary: "side-by-side plan table", isHero: false, seconds: 21 },
];

export const LOOKS: readonly Design[] = [
  { id: "dark", name: "Dark premium", summary: "near-black with gold accents", isHero: true, seconds: 12 },
  {
    id: "minimal",
    name: "Warm minimal",
    summary: "soft cream, muted brown type",
    isHero: true,
    slowPlatform: "android",
    seconds: 9,
  },
  { id: "sage", name: "Fresh sage", summary: "pale green, calm and light", isHero: true, seconds: 11 },
];

export const PLATFORMS = ["ios", "android", "react-native"] as const;

export const PAYWALL = "paywall";

export const SCREENS: readonly AppScreen[] = [
  ...[
    "Welcome",
    "Home",
    "Today",
    "Habit detail",
    "New habit",
    "Streaks",
    "Paywall",
    "Settings",
    "Profile",
  ].map(
    (name): AppScreen => ({
      kind: "screen",
      id: name.toLowerCase().replaceAll(" ", "-"),
      name,
      variants: name === "Home" ? 3 : 0,
    }),
  ),
  { kind: "flow", id: "onboarding", name: "Onboarding", screens: 3 },
  { kind: "flow", id: "upgrade", name: "Upgrade", screens: 2 },
];

export type Picture = "none" | "sketch" | "real";

/** A design's paywall on every platform, drawn as far as `picture` says; a slow platform stays a sketch. */
export function describe(design: Design, picture: Picture, slowIsDone: boolean): VariantDetails {
  const screens = Object.fromEntries(
    PLATFORMS.map((platform) => {
      const { src, regions } = pictureOf(design.id, platform === "android" ? "android" : "ios");
      const isLagging = design.slowPlatform === platform && !slowIsDone;
      const kind = picture === "real" && isLagging ? "sketch" : picture;
      const screen: PreviewScreen = {
        id: PAYWALL,
        image:
          kind === "none"
            ? null
            : kind === "real"
              ? { kind, src, seconds: RENDER_SECONDS[platform] }
              : { kind, src },
        regions,
      };
      return [platform, [screen]];
    }),
  );
  const isReady = picture === "real" && (design.slowPlatform === undefined || slowIsDone);
  return { name: design.name, summary: design.summary, screens, seconds: isReady ? design.seconds : null };
}

const pictures = new Map<string, ReturnType<typeof mockScreen>>();

/** Each design's drawn paywall, made once per platform. */
function pictureOf(designId: string, platform: "ios" | "android") {
  const key = `${designId}-${platform}`;
  const cached = pictures.get(key);
  if (cached !== undefined) return cached;
  const picture = mockScreen(designId, platform);
  pictures.set(key, picture);
  return picture;
}

const RENDER_SECONDS: Readonly<Record<Platform, number>> = { ios: 3.6, android: 8.6, "react-native": 1.2 };
