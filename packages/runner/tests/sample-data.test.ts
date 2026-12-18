import { readdir } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { type AgentAdapter, claudeCode, codex, writeSampleData } from "../src/index.js";
import { sampleInstruction } from "../src/sample-data.js";
import { PASSING_CHECK } from "./helpers/agent.js";
import { tempDir } from "./helpers/repo.js";

const REQUEST = { repo: "/apps/shop", file: "Sources/Cart.swift", view: "Cart", previewName: "Sample" };
const CODE = '#Preview("Sample") { Cart(items: []) }';

const answering = (script: string): AgentAdapter => ({
  name: "fake-agent",
  readyCheck: PASSING_CHECK,
  sandboxed: true,
  passEnv: [],
  command: () => {
    throw new Error("Not a run.");
  },
  read: () => ({ file: process.execPath, args: ["-e", script], env: {} }),
});

describe("the sample data job's tools", () => {
  it("lets Claude Code only read, and only the app", () => {
    const { args } = claudeCode.read!("Write it.", "/apps/shop");
    expect(args[args.indexOf("--tools") + 1]).toBe("Read,Grep,Glob");
    const { permissions } = JSON.parse(args[args.indexOf("--settings") + 1] ?? "");
    expect(permissions.allow).toEqual([
      "Read(//apps/shop/**)",
      "Grep(//apps/shop/**)",
      "Glob(//apps/shop/**)",
    ]);
    expect(permissions.deny).toEqual(
      expect.arrayContaining(["Edit", "Write", "Bash", "WebFetch", "WebSearch"]),
    );
    expect(args).toContain("--strict-mcp-config");
  });

  it("keeps Codex in its read-only sandbox, off the web and the user's MCP servers", () => {
    const { args } = codex.read!("Write it.", "/apps/shop");
    expect(args[args.indexOf("--sandbox") + 1]).toBe("read-only");
    expect(args).toEqual(expect.arrayContaining(["mcp_servers={}", 'web_search="disabled"']));
  });
});

describe("writing sample data", () => {
  it("gives the code in the agent's answer, and leaves no folder behind", async () => {
    const workDir = await tempDir();
    const answer = `Here it is:\n\`\`\`swift\n${CODE}\n\`\`\`\n`;
    const adapter = answering(`console.log(${JSON.stringify(answer)})`);
    await expect(writeSampleData(REQUEST, { adapter, workDir })).resolves.toBe(CODE);
    expect(await readdir(workDir)).toEqual([]);
  });

  it.each(["process.exit(1)", 'console.log("I need more.")', "setTimeout(() => {}, 10_000)"])(
    "says the agent couldn't for %s",
    async (script) => {
      const options = { adapter: answering(script), workDir: await tempDir(), timeoutMs: 1_000 };
      await expect(writeSampleData(REQUEST, options)).rejects.toThrow(
        "fake-agent couldn't write sample data.",
      );
    },
  );

  it("names the screen, and for a second try, gives what was tried and what went wrong", () => {
    expect(sampleInstruction(REQUEST)).toContain("The screen is Cart in /apps/shop/Sources/Cart.swift.");
    expect(sampleInstruction(REQUEST)).toContain('`#Preview("Sample") { ... }`');
    expect(sampleInstruction(REQUEST)).not.toContain("tried before");
    const again = sampleInstruction({ ...REQUEST, failed: { code: CODE, error: "no such type" } });
    expect(again).toContain(`This was tried before:\n${CODE}\n\nIt didn't work:\nno such type`);
  });
});
