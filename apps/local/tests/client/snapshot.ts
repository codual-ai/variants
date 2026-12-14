import type { Snapshot } from "../../src/api.js";

/** A workspace with one screen and no rounds yet, as the page first sees it. */
export const SNAPSHOT: Snapshot = {
  project: {
    name: "Acme",
    branch: "main",
    agent: "Coding agent",
    canFind: false,
    screens: [],
    github: null,
    asksBeforePullRequest: true,
  },
  screen: "paywall",
  tree: {
    current: "original",
    variants: [
      { id: "original", parent: null, branch: "main", platforms: ["ios"], status: { state: "built" } },
    ],
  },
  details: {},
  asks: [],
  queue: { asks: [], isHeld: false },
  emptyAsk: null,
  saved: {},
  undoableSave: null,
  pullRequests: {},
  starred: [],
  archived: [],
  notArchivable: {},
  fixed: { concept: false, layout: false, look: true, text: true, journey: true },
  suggestions: [],
  error: null,
};
