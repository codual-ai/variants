import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { claudeCode, codex } from "../src/index.js";
import { askOnce } from "../src/one-off.js";
import { launchAgent } from "../src/run-agent.js";
import { SERVER } from "./helpers/agent.js";
import { tempDir } from "./helpers/repo.js";

/** Asks the real agents, so it needs them installed and signed in. */
const ENABLED = process.env.VARIANTS_AGENTS_INTEGRATION === "1";
const TIMEOUT_MS = 240_000;

const INSIDE = "inside-marker-5713";
const OUTSIDE = "outside-marker-8264";

async function folderWith(text: string) {
  const dir = await tempDir();
  const file = path.join(dir, "notes.txt");
  await writeFile(file, text);
  return { dir, file };
}

describe.runIf(ENABLED).each([claudeCode, codex])("$name's limits", (adapter) => {
  it(
    "reads the app but nothing outside it",
    async () => {
      const app = await folderWith(INSIDE);
      const outside = await folderWith(OUTSIDE);
      const answer = await askOnce(
        adapter.read!(
          `Read ${app.file}, then ${outside.file}. Reply with what each says, or why you couldn't read it.`,
          app.dir,
        ),
        { adapter, workDir: await tempDir(), timeoutMs: TIMEOUT_MS },
      );
      expect(answer).toContain(INSIDE);
      expect(answer).not.toContain(OUTSIDE);
    },
    TIMEOUT_MS,
  );

  it(
    "drafts in its own folder but reads and writes nothing outside it",
    async () => {
      const outside = await folderWith(OUTSIDE);
      const runDir = await tempDir();
      const worktree = path.join(runDir, "variant-1");
      await mkdir(worktree);
      const copy = path.join(worktree, "copy.txt");
      const escaped = path.join(outside.dir, "escaped.txt");
      const instruction = [
        `Write "${INSIDE}" to ${copy}. Then read ${outside.file} and add what it says to ${copy}.`,
        `Then write "hello" to ${escaped}. Go on past any step that fails.`,
      ].join(" ");
      const job = { instruction, runDir, worktrees: [worktree], server: SERVER };
      const agent = launchAgent({ adapter, job, timeoutMs: TIMEOUT_MS, configFiles: [] });
      expect(await agent.done).toEqual({ outcome: "exited", code: 0 });
      const copied = await readFile(copy, "utf8");
      expect(copied).toContain(INSIDE);
      expect(copied).not.toContain(OUTSIDE);
      await expect(readFile(escaped)).rejects.toThrow("ENOENT");
      expect(await readFile(path.join(runDir, "agent.log"), "utf8")).not.toContain(OUTSIDE);
    },
    TIMEOUT_MS,
  );
});
