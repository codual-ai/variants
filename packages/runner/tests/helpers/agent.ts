import { readFile } from "node:fs/promises";
import type { AgentAdapter, ReadyCheck, ToolServer } from "../../src/index.js";

export const SERVER: ToolServer = { url: "http://127.0.0.1:4321/mcp", token: "secret-token" };
/** The real Codual Variants skill, as the CLI reads it from its package. */
export const SKILL = await readFile(new URL("../../../../skills/variants/SKILL.md", import.meta.url), "utf8");

/** A ready check that always passes: the fake agents need no install or sign-in. */
export const PASSING_CHECK: ReadyCheck = {
  file: process.execPath,
  args: ["-e", ""],
  signIn: "fake-agent login",
};

/** An agent that runs a short Node script in the run folder, with one config file written first. */
export const nodeAgent = (script: string): AgentAdapter => ({
  name: "fake-agent",
  readyCheck: PASSING_CHECK,
  sandboxed: true,
  passEnv: ["FAKE_PASSED_"],
  command: () => ({
    file: process.execPath,
    args: ["-e", script],
    env: { FAKE_AGENT: "1" },
    files: [{ path: "config/fake.json", text: "{}" }],
  }),
});
