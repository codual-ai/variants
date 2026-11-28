import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Tree } from "@codual/variants-core";
import {
  type LayoutKind,
  type LayoutNode,
  type ScreenFacts,
  screenFactsSchema,
} from "@codual/variants-fingerprint";
import type { AppFacts, FactsProvider, FileChanges } from "../../src/index.js";

export const SCREEN_FILE = "src/screen.tsx";
const SECTION_LENGTH = 100;

export interface Section {
  kind: LayoutKind;
  text: string;
  color: string;
}

export const BASE: readonly Section[] = [
  { kind: "stack-v", text: "Welcome", color: "#111111" },
  { kind: "list", text: "Plans", color: "#222222" },
  { kind: "stack-h", text: "Buy", color: "#333333" },
];

const span = (index: number, from: number, to: number) => ({
  file: SCREEN_FILE,
  line: index + 1,
  start: index * SECTION_LENGTH + from,
  end: index * SECTION_LENGTH + to,
});

/** A screen of sections stacked in a column, each holding one string drawn in one color. */
export function factsOf(sections: readonly Section[]): ScreenFacts {
  const children: LayoutNode[] = sections.map((section, index) => ({
    id: `root/${index}`,
    kind: section.kind,
    span: span(index, 0, 90),
    children: [{ id: `root/${index}/0`, kind: "text", span: span(index, 10, 20), children: [] }],
  }));
  return {
    tokens: {
      framework: "react-native",
      colors: sections.map((section, index) => ({ value: section.color, span: span(index, 30, 40) })),
      typeStyles: [],
      fonts: [],
      spacing: [],
      radii: [],
    },
    layout: { id: "root", kind: "stack-v", span: span(0, 0, sections.length * SECTION_LENGTH), children },
    strings: sections.map((section, index) => ({ text: section.text, span: span(index, 10, 20) })),
    journey: { screens: ["home"], actions: [] },
  };
}

/** The screen file's text for these sections, which `fakeFacts` reads back. */
export const screenSource = (sections: readonly Section[]) =>
  `export default ${JSON.stringify(factsOf(sections))};\n`;

const SOURCE_PREFIX = "export default ";

export const APP_TOKENS = { colors: { "colors.accent": "#3366cc" }, type: { "type.title": "30 heavy" } };

/** Reads facts from screen files written by `screenSource`, the way Designlane reads them from real code. */
export const fakeFacts: FactsProvider = {
  async readApp(root) {
    return view(await readFile(path.join(root, SCREEN_FILE), "utf8"));
  },
};

function view(source: string): AppFacts {
  const facts = screenFactsSchema.parse(
    JSON.parse(source.slice(SOURCE_PREFIX.length).trim().replace(/;$/, "")),
  );
  return {
    screens: () => [{ id: "home", name: "Home", file: SCREEN_FILE, framework: "react-native" }],
    withChanges: async (changes: FileChanges) => view(changes.get(SCREEN_FILE) ?? source),
    screenFacts: () => facts,
    filesFor: () => [{ file: SCREEN_FILE, why: "declaration" }],
    tokens: () => APP_TOKENS,
    parts: () => facts.layout.children.map((node) => ({ id: node.id, label: node.id, span: node.span })),
    unreadableLayout: () => facts.layoutUnavailable,
    skipped: { truncated: false, unreadable: [] },
  };
}

/** A tree holding only the app as it is. */
export const rootTree = (): Tree => ({
  current: "root",
  variants: [
    { id: "root", parent: null, branch: "main", platforms: ["react-native"], status: { state: "built" } },
  ],
});
