import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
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

describe("replying to an ask", () => {
  const REPLY = "What would you like to change on Paywall?";

  it("hands the agent what the user calls the selected screen, to tell whether the ask is about it", async () => {
    const { run } = await startRun({ screenName: "Plans" });
    expect(run.context()).toMatchObject({
      selection: { kind: "screen", screen: "home" },
      screenName: "Plans",
    });
    const { run: unnamed } = await startRun();
    expect(unnamed.context().screenName).toBeNull();
  });

  it("stops the agent, with the reply and no variants", async () => {
    const { run } = await startRun();
    const script = "require('node:fs').writeFileSync('started', ''); setInterval(() => {}, 1000)";
    const agent = run.startAgent(nodeAgent(script), SERVER, { skill: SKILL });
    await vi.waitFor(() => expect(existsSync(path.join(run.dir, "started"))).toBe(true), 5_000);
    expect(run.reply).toBeUndefined();
    run.replyToAsk(REPLY);
    expect(() => run.plan(LAYOUT_PLAN)).toThrow("this run is over");
    expect(() => run.replyToAsk("Another")).toThrow("this run is over");
    await agent.done;
    expect(run.reply).toBe(REPLY);
    expect(run.variants.map(({ status }) => status.state)).toEqual(["failed", "failed", "failed"]);
  });

  it("is refused once variants are planned, and for a redo", async () => {
    const { run } = await startRun();
    run.plan(LAYOUT_PLAN);
    expect(() => run.replyToAsk(REPLY)).toThrow("already planned");
    const keep = { concept: true, layout: false, look: false, text: true, journey: true };
    const { run: redo } = await startRun({ mode: "redo", count: 1, keep });
    expect(() => redo.replyToAsk(REPLY)).toThrow("always designed");
    expect([run.reply, redo.reply]).toEqual([undefined, undefined]);
  });

  it("is taken with references, since an ask about another screen may have some", async () => {
    const { run } = await startRun({ references: [{ kind: "link", url: "https://example.com" }] });
    const otherScreen =
      "You asked for Home, but the selected screen is Plans. Pick Home in the screen list (if it isn't there, it " +
      "can't be previewed yet), or say what to change on Plans.";
    run.replyToAsk(otherScreen);
    expect(run.reply).toBe(otherScreen);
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
    expect(gitIn(repo, "branch", "--list", "variants/*", "--format=%(refname:short)")).toBe(
      `variants/${run.id}/1`,
    );
  });
});
