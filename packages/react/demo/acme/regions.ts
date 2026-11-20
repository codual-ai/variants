import type { Region } from "../../src/index.js";

/** Where each part sits on each captured screen, as fractions of the screen. */
export const REGIONS: Readonly<Record<string, readonly Region[]>> = {
  "current-ios": [
    { id: "header", label: "Header", rect: { x: 0.065, y: 0.127, width: 0.87, height: 0.167 } },
    { id: "benefits", label: "Benefits", rect: { x: 0.065, y: 0.323, width: 0.87, height: 0.259 } },
    { id: "plans", label: "Plans", rect: { x: 0.065, y: 0.656, width: 0.87, height: 0.179 } },
    { id: "cta", label: "Buy button", rect: { x: 0.065, y: 0.852, width: 0.87, height: 0.101 } },
  ],
  "current-android": [
    { id: "header", label: "Header", rect: { x: 0.065, y: 0.109, width: 0.87, height: 0.167 } },
    { id: "benefits", label: "Benefits", rect: { x: 0.065, y: 0.305, width: 0.87, height: 0.258 } },
    { id: "plans", label: "Plans", rect: { x: 0.065, y: 0.657, width: 0.87, height: 0.179 } },
    { id: "cta", label: "Buy button", rect: { x: 0.065, y: 0.853, width: 0.87, height: 0.101 } },
  ],
  "imgtop-ios": [
    { id: "header", label: "Header", rect: { x: 0, y: 0, width: 1, height: 0.532 } },
    { id: "benefits", label: "Benefits", rect: { x: 0.065, y: 0.557, width: 0.87, height: 0.063 } },
    { id: "plans", label: "Plans", rect: { x: 0.065, y: 0.719, width: 0.87, height: 0.117 } },
    { id: "cta", label: "Buy button", rect: { x: 0.065, y: 0.852, width: 0.87, height: 0.101 } },
  ],
  "imgtop-android": [
    { id: "header", label: "Header", rect: { x: 0, y: 0, width: 1, height: 0.531 } },
    { id: "benefits", label: "Benefits", rect: { x: 0.065, y: 0.555, width: 0.87, height: 0.063 } },
    { id: "plans", label: "Plans", rect: { x: 0.065, y: 0.72, width: 0.87, height: 0.116 } },
    { id: "cta", label: "Buy button", rect: { x: 0.065, y: 0.853, width: 0.87, height: 0.101 } },
  ],
  "tiles-ios": [
    { id: "header", label: "Header", rect: { x: 0.065, y: 0.131, width: 0.87, height: 0.077 } },
    { id: "benefits", label: "Benefits", rect: { x: 0.065, y: 0.235, width: 0.87, height: 0.377 } },
    { id: "plans", label: "Plans", rect: { x: 0.065, y: 0.719, width: 0.87, height: 0.117 } },
    { id: "cta", label: "Buy button", rect: { x: 0.065, y: 0.852, width: 0.87, height: 0.101 } },
  ],
  "tiles-android": [
    { id: "header", label: "Header", rect: { x: 0.065, y: 0.114, width: 0.87, height: 0.077 } },
    { id: "benefits", label: "Benefits", rect: { x: 0.065, y: 0.218, width: 0.87, height: 0.376 } },
    { id: "plans", label: "Plans", rect: { x: 0.065, y: 0.72, width: 0.87, height: 0.116 } },
    { id: "cta", label: "Buy button", rect: { x: 0.065, y: 0.853, width: 0.87, height: 0.101 } },
  ],
  "compare-ios": [
    { id: "header", label: "Header", rect: { x: 0.065, y: 0.129, width: 0.87, height: 0.077 } },
    { id: "benefits", label: "Benefits", rect: { x: 0.065, y: 0.231, width: 0.87, height: 0.275 } },
    { id: "plans", label: "Plans", rect: { x: 0.065, y: 0.656, width: 0.87, height: 0.179 } },
    { id: "cta", label: "Buy button", rect: { x: 0.065, y: 0.852, width: 0.87, height: 0.101 } },
  ],
  "compare-android": [
    { id: "header", label: "Header", rect: { x: 0.065, y: 0.112, width: 0.87, height: 0.077 } },
    { id: "benefits", label: "Benefits", rect: { x: 0.065, y: 0.213, width: 0.87, height: 0.274 } },
    { id: "plans", label: "Plans", rect: { x: 0.065, y: 0.657, width: 0.87, height: 0.179 } },
    { id: "cta", label: "Buy button", rect: { x: 0.065, y: 0.853, width: 0.87, height: 0.101 } },
  ],
  "dark-ios": [
    { id: "header", label: "Header", rect: { x: 0, y: 0, width: 1, height: 0.532 } },
    { id: "benefits", label: "Benefits", rect: { x: 0.065, y: 0.557, width: 0.87, height: 0.063 } },
    { id: "plans", label: "Plans", rect: { x: 0.065, y: 0.719, width: 0.87, height: 0.117 } },
    { id: "cta", label: "Buy button", rect: { x: 0.065, y: 0.852, width: 0.87, height: 0.101 } },
  ],
  "dark-android": [
    { id: "header", label: "Header", rect: { x: 0, y: 0, width: 1, height: 0.531 } },
    { id: "benefits", label: "Benefits", rect: { x: 0.065, y: 0.555, width: 0.87, height: 0.063 } },
    { id: "plans", label: "Plans", rect: { x: 0.065, y: 0.72, width: 0.87, height: 0.116 } },
    { id: "cta", label: "Buy button", rect: { x: 0.065, y: 0.853, width: 0.87, height: 0.101 } },
  ],
  "minimal-ios": [
    { id: "header", label: "Header", rect: { x: 0, y: 0, width: 1, height: 0.532 } },
    { id: "benefits", label: "Benefits", rect: { x: 0.065, y: 0.557, width: 0.87, height: 0.063 } },
    { id: "plans", label: "Plans", rect: { x: 0.065, y: 0.719, width: 0.87, height: 0.117 } },
    { id: "cta", label: "Buy button", rect: { x: 0.065, y: 0.852, width: 0.87, height: 0.101 } },
  ],
  "minimal-android": [
    { id: "header", label: "Header", rect: { x: 0, y: 0, width: 1, height: 0.531 } },
    { id: "benefits", label: "Benefits", rect: { x: 0.065, y: 0.555, width: 0.87, height: 0.063 } },
    { id: "plans", label: "Plans", rect: { x: 0.065, y: 0.72, width: 0.87, height: 0.116 } },
    { id: "cta", label: "Buy button", rect: { x: 0.065, y: 0.853, width: 0.87, height: 0.101 } },
  ],
  "sage-ios": [
    { id: "header", label: "Header", rect: { x: 0, y: 0, width: 1, height: 0.532 } },
    { id: "benefits", label: "Benefits", rect: { x: 0.065, y: 0.557, width: 0.87, height: 0.063 } },
    { id: "plans", label: "Plans", rect: { x: 0.065, y: 0.719, width: 0.87, height: 0.117 } },
    { id: "cta", label: "Buy button", rect: { x: 0.065, y: 0.852, width: 0.87, height: 0.101 } },
  ],
  "sage-android": [
    { id: "header", label: "Header", rect: { x: 0, y: 0, width: 1, height: 0.531 } },
    { id: "benefits", label: "Benefits", rect: { x: 0.065, y: 0.555, width: 0.87, height: 0.063 } },
    { id: "plans", label: "Plans", rect: { x: 0.065, y: 0.72, width: 0.87, height: 0.116 } },
    { id: "cta", label: "Buy button", rect: { x: 0.065, y: 0.853, width: 0.87, height: 0.101 } },
  ],
};
