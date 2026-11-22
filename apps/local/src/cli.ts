#!/usr/bin/env node
import { execFile } from "node:child_process";
import { realpath } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { createReactNativeRenderer } from "@variance/render";
import {
  type AgentAdapter,
  claudeCode,
  codex,
  cursor,
  designlaneFacts,
  git,
  pruneRuns,
  runsFolderFor,
} from "@variance/runner";
import { z } from "zod";
import { agentRuns } from "./server/ask-run.js";
import { serveWorkspace } from "./server/http.js";
import { Previews } from "./server/previews.js";
import { Store } from "./server/store.js";
import { Workspace } from "./server/workspace.js";

const HELP = `Explore real-code variants of your app's screens in your browser.

Usage:
  npx @codual/variance [options]
  variance [options]            (once installed)

Run it in your app's git repository. Variance reads the app, starts a local page and opens it.

Options:
  --agent <name>              The coding agent that makes variants: claude-code (default) or codex.
  --port <number>             The port to serve the page on (default: any free port).
  --no-open                   Print the page's link without opening a browser.
  --allow-unsandboxed-agent   Allow --agent cursor, which has no sandbox and can run any command as you.
  --help                      Show this help.

Example:
  npx @codual/variance --agent codex`;

const AGENT_NAMES = ["claude-code", "codex", "cursor"] as const;
const AGENTS: Readonly<Record<(typeof AGENT_NAMES)[number], { adapter: AgentAdapter; label: string }>> = {
  "claude-code": { adapter: claudeCode, label: "Claude Code" },
  codex: { adapter: codex, label: "Codex" },
  cursor: { adapter: cursor, label: "Cursor" },
};

const flagsSchema = z
  .object({
    agent: z.enum(AGENT_NAMES, { error: "--agent is claude-code, codex or cursor." }),
    port: z.coerce
      .number({ error: "--port is a number." })
      .int()
      .min(0)
      .max(65_535, "--port is at most 65535."),
    open: z.boolean(),
    "allow-unsandboxed-agent": z.boolean(),
  })
  .refine((flags) => flags.agent !== "cursor" || flags["allow-unsandboxed-agent"], {
    error: "Cursor has no sandbox and can run any command as you; add --allow-unsandboxed-agent to use it.",
  });

const EXIT_CODES = { SIGINT: 130, SIGTERM: 143 } as const;
const OPENERS: Partial<Record<NodeJS.Platform, readonly [string, ...string[]]>> = {
  darwin: ["open"],
  linux: ["xdg-open"],
  win32: ["cmd", "/c", "start", ""],
};

async function main() {
  const { values } = parseArgs({
    options: {
      agent: { type: "string", default: "claude-code" },
      port: { type: "string", default: "0" },
      open: { type: "boolean", default: true },
      "allow-unsandboxed-agent": { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
    strict: true,
    allowNegative: true,
  });
  if (values.help) {
    console.log(HELP);
    return;
  }
  const parsed = flagsSchema.safeParse(values);
  if (!parsed.success) throw new Error(parsed.error.issues.map((issue) => issue.message).join(" "));
  const flags = parsed.data;
  const agent = AGENTS[flags.agent];

  const repo = await gitRoot();
  await pruneRuns();
  console.log("Reading your app…");
  const facts = await designlaneFacts.readApp(repo);
  const workDir = runsFolderFor(repo);
  const previewsDir = path.join(workDir, "previews");
  const previews = new Previews(createReactNativeRenderer(), previewsDir);
  const workspace = await Workspace.create({
    repo,
    workDir,
    facts,
    factsProvider: designlaneFacts,
    store: new Store(workDir),
    previews,
    startRun: agentRuns({ adapter: agent.adapter, allowUnsandboxedAgent: flags["allow-unsandboxed-agent"] }),
    project: { name: path.basename(repo), agent: agent.label },
  });
  const server = await serveWorkspace({
    workspace,
    clientDir: fileURLToPath(new URL("./client/", import.meta.url)),
    previewsDir,
    port: flags.port,
  });
  console.log(`Variance is running at ${server.url}\nPress Ctrl+C to stop.`);
  if (flags.open) openBrowser(server.url);
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => {
      console.log("Stopping Variance…");
      void Promise.all([workspace.close(), server.close()]).finally(() => process.exit(EXIT_CODES[signal]));
    });
  }
}

async function gitRoot(): Promise<string> {
  const root = await git(process.cwd(), ["rev-parse", "--show-toplevel"]).catch(() => {
    throw new Error("Run Variance in your app's git repository: it keeps each variant on its own branch.");
  });
  return realpath(root.trim());
}

function openBrowser(url: string) {
  const [file, ...args] = OPENERS[process.platform] ?? [];
  if (file === undefined) return;
  execFile(file, [...args, url], (error) => {
    if (error !== null) console.log("Couldn't open a browser; open the link above instead.");
  });
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
