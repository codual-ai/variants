import { Bell, ChartColumn, Infinity as InfinityIcon, type LucideIcon, Shield } from "lucide-react";

/** The paywall's colors in one look. */
export interface Palette {
  readonly background: string;
  readonly ink: string;
  readonly soft: string;
  readonly accent: string;
  readonly onAccent: string;
  readonly card: string;
  readonly line: string;
  readonly tint: string;
  readonly heroTop: string;
  readonly heroBottom: string;
  readonly heroInk: string;
  readonly chip: string;
}

export const PALETTES = {
  warm: {
    background: "#fbf6ef",
    ink: "#2b211b",
    soft: "#8a7768",
    accent: "#e4572e",
    onAccent: "#ffffff",
    card: "#ffffff",
    line: "#eee3d6",
    tint: "#fde7dc",
    heroTop: "#f9c784",
    heroBottom: "#e4572e",
    heroInk: "#ffffff",
    chip: "#ffffff",
  },
  dark: {
    background: "#110f0d",
    ink: "#f5ede2",
    soft: "#a39483",
    accent: "#d9b26f",
    onAccent: "#1a140c",
    card: "#1b1815",
    line: "#2e2823",
    tint: "#2a2219",
    heroTop: "#5a4220",
    heroBottom: "#15110d",
    heroInk: "#f5ede2",
    chip: "#1f1b17",
  },
  minimal: {
    background: "#f5f0e9",
    ink: "#3b3029",
    soft: "#8f8073",
    accent: "#8a5a3b",
    onAccent: "#ffffff",
    card: "#fbf8f4",
    line: "#e4dace",
    tint: "#ece2d6",
    heroTop: "#efe6da",
    heroBottom: "#d9c3a8",
    heroInk: "#3b3029",
    chip: "#fbf8f4",
  },
  sage: {
    background: "#f1f5ee",
    ink: "#1f2b21",
    soft: "#6e7f70",
    accent: "#4e7a55",
    onAccent: "#ffffff",
    card: "#ffffff",
    line: "#dce6d8",
    tint: "#e1ecdd",
    heroTop: "#c9deb9",
    heroBottom: "#4e7a55",
    heroInk: "#ffffff",
    chip: "#ffffff",
  },
} satisfies Record<string, Palette>;

export type Layout = "list" | "hero" | "tiles" | "compare";

/** Each demo design as a layout and a look. */
export const DESIGNS: Readonly<Record<string, { readonly layout: Layout; readonly palette: Palette }>> = {
  current: { layout: "list", palette: PALETTES.warm },
  imgtop: { layout: "hero", palette: PALETTES.warm },
  tiles: { layout: "tiles", palette: PALETTES.warm },
  compare: { layout: "compare", palette: PALETTES.warm },
  dark: { layout: "hero", palette: PALETTES.dark },
  minimal: { layout: "hero", palette: PALETTES.minimal },
  sage: { layout: "hero", palette: PALETTES.sage },
};

export const WIDTH = 390;
export const HEIGHT = 844;
export const SIDE = 24;
export const BENEFITS: readonly (readonly [LucideIcon, string, string])[] = [
  [InfinityIcon, "Unlimited habits", "Track as many as you like"],
  [Shield, "Streak protection", "Keep your streak on busy days"],
  [ChartColumn, "Weekly insights", "See what is working"],
  [Bell, "Smart reminders", "Nudges at the right moment"],
];
export const CTA_TOP = 726;
export const TILE_COLORS = ["#fde1d3", "#fcebc7", "#e3ecd9", "#f3dcd6"];
/** Shorter lines that fit a tile. */
export const TILE_DETAILS = ["As many as you like", "Safe on busy days", "See what works", "Right on time"];
