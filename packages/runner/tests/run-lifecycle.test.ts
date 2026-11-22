import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { nodeAgent, SERVER, SKILL } from "./helpers/agent.js";
import { gitIn } from "./helpers/repo.js";
import { appRepo, LAYOUT_PLAN, LAYOUTS, startRun, writeScreen } from "./helpers/runs.js";
import { rootTree } from "./helpers/screen.js";

describe("labels", () => {
  it("puts the plan's labels and reasons in the tree and shows earlier runs' labels in the context", async () => {
    const { run } = await startRun();
    run.plan(LAYOUT_PLAN);
    expect(run.tree.variants.map((variant) => variant.label)).toEqual([undefined, "Cards", "Tabs", "Form"]);
    expect(run.tree.variants[1]?.summary).toBe("Bets on cards.");
    const app = await appRepo();
    const tree = {
      ...rootTree(),
      variants: [...rootTree().variants, { ...run.tree.variants[1]!, parent: "root" }],
    };
    const { run: next } = await startRun({}, app, tree);
    expect(next.context().earlierLabels).toEqual(["Cards"]);
  });
});

describe("closing a run", () => {
  it("removes the agent's config files and keeps its log", async () => {
    const { run } = await startRun();
    const agent = nodeAgent("console.log('done')");
    await run.startAgent(agent, SERVER, { skill: SKILL }).done;
    await run.close();
    expect(existsSync(path.join(run.dir, "config/fake.json"))).toBe(false);
    expect(existsSync(path.join(run.dir, "agent.log"))).toBe(true);
  });

  it("refuses submits once closed", async () => {
    const { run } = await startRun();
    run.plan(LAYOUT_PLAN);
    await run.close();
    await expect(run.submit(1)).rejects.toThrow("closed");
  });

  it("removes every worktree and keeps only accepted variants' branches", async () => {
    const { run, repo } = await startRun();
    run.plan(LAYOUT_PLAN);
    await writeScreen(run, 1, LAYOUTS[1]);
    await run.submit(1);
    await run.close();
    expect([1, 2, 3].map((number) => existsSync(path.join(run.dir, `variant-${number}`)))).toEqual([
      false,
      false,
      false,
    ]);
    expect(gitIn(repo, "branch", "--list", "variance/*", "--format=%(refname:short)")).toBe(
      `variance/${run.id}/1`,
    );
  });
});
