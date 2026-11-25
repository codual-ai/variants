import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_RETRIES, REPLACEMENT_BUDGET_MS } from "../src/index.js";
import { nodeAgent, SERVER, SKILL } from "./helpers/agent.js";
import { LAYOUT_PLAN, startRun, writeVariant } from "./helpers/runs.js";

describe("the replacement budget", () => {
  afterEach(() => vi.restoreAllMocks());

  it("stops the agent when the budget runs out after a replacement", async () => {
    const { run } = await startRun();
    run.plan(LAYOUT_PLAN);
    const agent = run.startAgent(nodeAgent("setTimeout(() => {}, 60000)"), SERVER, { skill: SKILL });
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + REPLACEMENT_BUDGET_MS - 50);
    await writeVariant(run, 3, { ".github/workflows/ci.yml": "on: push" });
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) await run.submit(3);
    await agent.done;
    expect(run.variants.map((variant) => variant.status.state)).toEqual([
      "failed",
      "failed",
      "rejected",
      "failed",
    ]);
  });
});
