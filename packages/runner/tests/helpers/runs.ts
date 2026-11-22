import path from "node:path";
import type { Keep } from "@variance/core";
import { afterEach } from "vitest";
import { type Plan, Run, type RunEvent, type RunRequest, type VariantNumber } from "../../src/index.js";
import { tempRepo, writeFiles } from "./repo.js";
import { BASE, fakeFacts, rootTree, SCREEN_FILE, type Section, screenSource } from "./screen.js";

export const NEW_LAYOUTS: Keep = { layout: false, look: true, text: true, journey: true };

/** Three layouts that differ from the base and from each other in at least two sections. */
export const LAYOUTS: Readonly<Record<1 | 2 | 3, readonly Section[]>> = {
  1: BASE.map((section, index) => ({ ...section, kind: (["grid", "scroll", "stack-h"] as const)[index]! })),
  2: BASE.map((section, index) => ({ ...section, kind: (["stack-h", "tabs", "form"] as const)[index]! })),
  3: BASE.map((section, index) => ({ ...section, kind: (["form", "grid", "tabs"] as const)[index]! })),
};

export const LAYOUT_PLAN: Plan = {
  directions: [
    { label: "Cards", reason: "Bets on cards.", choices: layoutChoices("cards", "grid") },
    { label: "Tabs", reason: "Bets on tabs.", choices: layoutChoices("tabs", "row") },
    { label: "Form", reason: "Bets on form.", choices: layoutChoices("form", "columns") },
  ],
};

function layoutChoices(plans: string, header: string): Plan["directions"][number]["choices"] {
  return [
    { aspect: "layout", name: "plans", value: plans },
    { aspect: "layout", name: "header", value: header },
  ];
}

const open: Run[] = [];

afterEach(async () => {
  await Promise.all(open.splice(0).map((run) => run.close()));
});

/** A repository holding a one-screen app. */
export const appRepo = () =>
  tempRepo({
    [SCREEN_FILE]: screenSource(BASE),
    "src/session.ts": "export const session = {};\n",
    "package.json": "{}\n",
    ".gitignore": "node_modules/\n",
  });

type AppRepo = Awaited<ReturnType<typeof appRepo>>;

/** A run over the app, closed after the test, with every event it emits recorded. */
export async function startRun(request: Partial<RunRequest> = {}, app?: AppRepo, tree = rootTree()) {
  const { repo, workDir, baseCommit } = app ?? (await appRepo());
  const run = await Run.create(
    {
      repo,
      baseCommit,
      workDir,
      platform: "react-native",
      selection: { kind: "screen", screen: "home" },
      ask: "Make the plans easier to compare.",
      keep: NEW_LAYOUTS,
      mode: "explore",
      count: 3,
      ...request,
    },
    { tree, parent: "root", facts: fakeFacts },
  );
  open.push(run);
  const events: RunEvent[] = [];
  run.subscribe((event) => events.push(event));
  return { run, repo, baseCommit, events };
}

export const worktreeOf = (run: Run, number: VariantNumber) => path.join(run.dir, `variant-${number}`);

/** Writes files into a variant's worktree, as the agent would. */
export const writeVariant = (run: Run, number: VariantNumber, files: Readonly<Record<string, string>>) =>
  writeFiles(worktreeOf(run, number), files);

export const writeScreen = (run: Run, number: VariantNumber, sections: readonly Section[]) =>
  writeVariant(run, number, { [SCREEN_FILE]: screenSource(sections) });

export const statusOf = (run: Run, number: VariantNumber) =>
  run.tree.variants.find((variant) => variant.id === `${run.id}/${number}`)?.status;
