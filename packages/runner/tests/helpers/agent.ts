import { readFile } from "node:fs/promises";
import type { AgentAdapter, ToolServer } from "../../src/index.js";

export const SERVER: ToolServer = { url: "http://127.0.0.1:4321/mcp", token: "secret-token" };
/** The real Codual Variants skill, as the CLI reads it from its package. */
export const SKILL = await readFile(new URL("../../../../skills/variants/SKILL.md", import.meta.url), "utf8");

/** An agent that runs a short Node script in the run folder, with one config file written first. */
export const nodeAgent = (script: string): AgentAdapter => ({
  name: "fake-agent",
  sandboxed: true,
  passEnv: ["FAKE_PASSED_"],
  command: () => ({
    file: process.execPath,
    args: ["-e", script],
    env: { FAKE_AGENT: "1" },
    files: [{ path: "config/fake.json", text: "{}" }],
  }),
});
