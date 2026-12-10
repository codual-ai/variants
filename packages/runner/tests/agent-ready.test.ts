import { describe, expect, it } from "vitest";
import {
  type AgentAdapter,
  checkAgent,
  claudeCode,
  codex,
  notReadyMessage,
  type ReadyCheck,
} from "../src/index.js";
import { nodeAgent } from "./helpers/agent.js";

const SIGNED_OUT = /^Not logged in/m;

/** A fake agent whose ready check runs `script` in Node and knows Codex's signed-out words. */
const agentRunning = (script: string, check: Partial<ReadyCheck> = {}): AgentAdapter => ({
  ...nodeAgent(""),
  readyCheck: {
    file: process.execPath,
    args: ["-e", script],
    signIn: "fake-agent login",
    signedOut: SIGNED_OUT,
    ...check,
  },
});
const SAYS_SIGNED_OUT = 'console.log("Not logged in"); process.exit(1)';

describe("checking the coding agent before Codual starts", () => {
  it("is ready when the check passes, and signed out only when it says so", async () => {
    expect(await checkAgent(agentRunning("process.exit(0)"))).toEqual({ kind: "ready" });
    expect(await checkAgent(agentRunning(SAYS_SIGNED_OUT))).toEqual({ kind: "signed-out" });
  });

  it("counts any other failure as ready, so a broken check never blocks a working agent", async () => {
    expect(await checkAgent(agentRunning('console.error("Error checking login"); process.exit(1)'))).toEqual({
      kind: "ready",
    });
    const cantTell: AgentAdapter = {
      ...nodeAgent(""),
      readyCheck: { file: process.execPath, args: ["-e", SAYS_SIGNED_OUT], signIn: "fake-agent login" },
    };
    expect(await checkAgent(cantTell)).toEqual({ kind: "ready" });
  });

  it("counts a check that runs out of time as ready, whatever it printed, even one that ignores SIGTERM", async () => {
    const slow = agentRunning(
      'process.on("SIGTERM", () => {}); console.log("Not logged in"); setTimeout(() => process.exit(1), 5000)',
    );
    const started = performance.now();
    expect(await checkAgent(slow, { timeoutMs: 200 })).toEqual({ kind: "ready" });
    expect(performance.now() - started).toBeLessThan(3_000);
  });

  it("says the agent isn't installed when its command can't be found, even with a key set", async () => {
    process.env.FAKE_PASSED_KEY = "key";
    try {
      const missing = agentRunning("", { file: "variants-no-such-agent", keyVariables: ["FAKE_PASSED_KEY"] });
      expect(await checkAgent(missing)).toEqual({ kind: "not-installed" });
    } finally {
      delete process.env.FAKE_PASSED_KEY;
    }
  });

  it("counts a key that signs the agent in, when the agent gets that variable", async () => {
    const keyed = (name: string) => agentRunning(SAYS_SIGNED_OUT, { keyVariables: [name] });
    process.env.FAKE_PASSED_KEY = "key";
    process.env.FAKE_PASSED_EMPTY_KEY = " ";
    process.env.FAKE_HIDDEN_KEY = "key";
    try {
      expect(await checkAgent(keyed("FAKE_PASSED_KEY"))).toEqual({ kind: "ready" });
      expect(await checkAgent(keyed("FAKE_PASSED_EMPTY_KEY"))).toEqual({ kind: "signed-out" });
      expect(await checkAgent(keyed("FAKE_HIDDEN_KEY"))).toEqual({ kind: "signed-out" });
    } finally {
      delete process.env.FAKE_PASSED_KEY;
      delete process.env.FAKE_PASSED_EMPTY_KEY;
      delete process.env.FAKE_HIDDEN_KEY;
    }
  });

  it("matches what Claude Code and Codex print when they're signed out", () => {
    expect(claudeCode.readyCheck.signedOut?.test('{\n  "loggedIn": false,\n  "authMethod": "none"\n}')).toBe(
      true,
    );
    expect(claudeCode.readyCheck.signedOut?.test('{\n  "loggedIn": true\n}')).toBe(false);
    expect(codex.readyCheck.signedOut?.test("Not logged in\n")).toBe(true);
    expect(codex.readyCheck.signedOut?.test("Logged in using ChatGPT\n")).toBe(false);
  });

  it("says plainly what to do, with each agent's own sign-in command", () => {
    expect(notReadyMessage("Claude Code", claudeCode, { kind: "signed-out" })).toBe(
      "Claude Code isn't signed in. Run claude auth login, then run variants again.",
    );
    expect(notReadyMessage("Codex", codex, { kind: "not-installed" })).toBe(
      "Codex isn't installed, or isn't on your PATH. Install it, then run variants again.",
    );
    expect(notReadyMessage("Codex", codex, { kind: "ready" })).toBeUndefined();
  });
});
