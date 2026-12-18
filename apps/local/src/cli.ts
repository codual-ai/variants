#!/usr/bin/env node
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  type AgentAdapter,
  checkAgent,
  claudeCode,
  codex,
  cursor,
  designlaneFacts,
  findInspiration,
  type MoreFinds,
  notReadyMessage,
  pruneRuns,
  runsFolderFor,
  type SampleRequest,
  writeSampleData,
} from "@codual/variants-runner";
import { z } from "zod";
import { serveChatTools } from "./chat/serve-chat-tools.js";
import { connectWorkspace } from "./chat/workspace-client.js";
import { agentRuns } from "./server/ask-run.js";
import { serveWorkspace } from "./server/http.js";
import { Previews, rendererFor } from "./server/previews.js";
import { gitRoot } from "./server/repo.js";
import { SavedReferences } from "./server/saved-references.js";
import { origin, SESSION_PATH } from "./server/security.js";
import { Store } from "./server/store.js";
import { Workspace } from "./server/workspace.js";
import { claimServer, lockFileFor, releaseAfter } from "./server-lock.js";
import { readSessionFile, removeSessionFile, sessionFileFor, writeSessionFile } from "./session-file.js";
import { runSetup, SETUP_TOOLS } from "./setup/setup.js";
import { PACKAGE } from "./setup/versions.js";

const RUNNING_CHECK_MS = 2_000;

const HELP = `Explore real-code variants of your app's screens in your browser.

Usage:
  npx @codual/variants [options]
  variants [options]            (once installed)
  variants mcp                  Run the chat tools for your coding agent (MCP over stdio).
  variants setup codex|cursor   Let Codex or Cursor ask Codual from chat, in this project.

Run it in your app's git repository. Codual reads the app, starts a local page and opens it.

Options:
  --agent <name>              The coding agent that makes variants: claude-code (default) or codex.
  --port <number>             The port to serve the page on (default: any free port).
  --no-open                   Print the page's link without opening a browser.
  --allow-unsandboxed-agent   Allow --agent cursor, which has no sandbox and can run any command as you.
  --dry-run                   With setup: print what it would write, without writing.
  --help                      Show this help.

Example:
  npx @codual/variants --agent codex`;

const AGENT_NAMES = ["claude-code", "codex", "cursor"] as const;
const AGENTS: Readonly<Record<(typeof AGENT_NAMES)[number], { adapter: AgentAdapter; label: string }>> = {
  "claude-code": { adapter: claudeCode, label: "Claude Code" },
  codex: { adapter: codex, label: "Codex" },
  cursor: { adapter: cursor, label: "Cursor" },
};

const flagsSchema = z
  .object({
    agent: z.enum(AGENT_NAMES, { error: "--agent must be claude-code, codex or cursor." }),
    port: z.coerce
      .number({ error: "--port must be a number." })
      .int()
      .min(0)
      .max(65_535, "--port must be 65535 or less."),
    open: z.boolean(),
    "allow-unsandboxed-agent": z.boolean(),
  })
  .refine((flags) => flags.agent !== "cursor" || flags["allow-unsandboxed-agent"], {
    error: "Cursor has no sandbox and can run any command as you; add --allow-unsandboxed-agent to use it.",
  });

type Flags = z.infer<typeof flagsSchema>;

const STARTING_ELSEWHERE =
  "Codual is starting for this project in another terminal. Wait for its link, or stop it and try again.";

const setupToolSchema = z.enum(SETUP_TOOLS, { error: "Use variants setup codex or variants setup cursor." });
const packageSchema = z.object({ version: z.string() });

const EXIT_CODES = { SIGINT: 130, SIGTERM: 143 } as const;
const OPENERS: Partial<Record<NodeJS.Platform, readonly [string, ...string[]]>> = {
  darwin: ["open"],
  linux: ["xdg-open"],
  win32: ["cmd", "/c", "start", ""],
};

// Reads a file this package ships, by its path from this one; the build copies the skills in beside it.
const readOwn = (file: string) => readFile(new URL(file, import.meta.url), "utf8");
const readOwnVersion = async () => packageSchema.parse(JSON.parse(await readOwn("../package.json"))).version;

async function main() {
  const { values, positionals } = parseArgs({
    options: {
      agent: { type: "string", default: "claude-code" },
      port: { type: "string", default: "0" },
      open: { type: "boolean", default: true },
      "allow-unsandboxed-agent": { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
    strict: true,
    allowNegative: true,
    allowPositionals: true,
  });
  if (values.help) {
    console.log(HELP);
    return;
  }
  const [command, ...extra] = positionals;
  if (command === "mcp" && extra.length === 0) return serveChatTools(await readOwnVersion());
  if (command === "setup" && extra.length <= 1) return setup(extra[0], values["dry-run"]);
  if (values["dry-run"]) throw new Error("--dry-run only works with variants setup.");
  if (command !== undefined)
    throw new Error(`Unknown command: ${positionals.join(" ")}. Run variants --help to see the commands.`);
  const parsed = flagsSchema.safeParse(values);
  if (!parsed.success) throw new Error(parsed.error.issues.map((issue) => issue.message).join(" "));
  const flags = parsed.data;
  const skill = await readOwn("./variants-skill.md");

  const repo = await gitRoot(process.cwd());
  const sessionFile = sessionFileFor(repo);
  // Claimed before anything starts, so two servers starting at once can't both run.
  const release = await claimServer(lockFileFor(repo));
  if (release === undefined) {
    const running = await runningWorkspaceUrl(sessionFile);
    if (running === undefined) throw new Error(STARTING_ELSEWHERE);
    console.log(`Codual is already running for this project at ${running}`);
    if (flags.open) openBrowser(running);
    return;
  }
  await serve({ repo, sessionFile, flags, skill, release }).catch(async (error: unknown) => {
    await release();
    throw error;
  });
}

interface Serving {
  repo: string;
  sessionFile: string;
  flags: Flags;
  skill: string;
  /** Lets go of the project's server lock, as the server stops. */
  release: () => Promise<void>;
}

/** Starts the workspace and its server on the project, until Ctrl+C or SIGTERM stops them. */
async function serve({ repo, sessionFile, flags, skill, release }: Serving) {
  const agent = AGENTS[flags.agent];
  const agentProblem = notReadyMessage(agent.label, agent.adapter, await checkAgent(agent.adapter));
  if (agentProblem !== undefined) throw new Error(agentProblem);
  await pruneRuns();
  console.log("Reading your app…");
  const facts = await designlaneFacts.readApp(repo);
  const workDir = runsFolderFor(repo);
  const previewsDir = path.join(workDir, "previews");
  const previews = new Previews(rendererFor, previewsDir);
  const workspace = await Workspace.create({
    repo,
    workDir,
    facts,
    factsProvider: designlaneFacts,
    store: new Store(workDir),
    previews,
    references: new SavedReferences(path.join(workDir, "references")),
    startRun: agentRuns({
      adapter: agent.adapter,
      allowUnsandboxedAgent: flags["allow-unsandboxed-agent"],
      skill,
      version: await readOwnVersion(),
    }),
    ...(agent.adapter.search !== undefined && {
      findInspiration: (query: string, signal: AbortSignal, more?: MoreFinds) =>
        findInspiration(query, {
          adapter: agent.adapter,
          workDir: path.join(workDir, "finds"),
          signal,
          more,
        }),
    }),
    ...(agent.adapter.read !== undefined && {
      writeSample: (request: SampleRequest, signal: AbortSignal) =>
        writeSampleData(request, { adapter: agent.adapter, workDir: path.join(workDir, "samples"), signal }),
    }),
    project: { name: path.basename(repo), agent: agent.label },
  });
  const server = await serveWorkspace({
    workspace,
    clientDir: fileURLToPath(new URL("./client/", import.meta.url)),
    previewsDir,
    port: flags.port,
  });
  await writeSessionFile(sessionFile, server.session).catch(async (error: unknown) => {
    await Promise.allSettled([workspace.close(), server.close()]);
    throw error;
  });
  console.log(`Codual is running at ${server.url}\nPress Ctrl+C to stop.`);
  if (flags.open) openBrowser(server.url);
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => {
      console.log("Stopping Codual…");
      const stopping = [workspace.close(), server.close(), removeSessionFile(sessionFile, server.session)];
      void releaseAfter(stopping, release)
        .then((failures) => {
          for (const failure of failures) console.error(messageOf(failure));
        })
        .finally(() => process.exit(EXIT_CODES[signal]));
    });
  }
}

async function setup(tool: string | undefined, dryRun: boolean) {
  const parsedTool = setupToolSchema.safeParse(tool);
  if (!parsedTool.success) throw new Error(parsedTool.error.issues.map((issue) => issue.message).join(" "));
  const spec = process.env.VARIANTS_CLI || `${PACKAGE}@${await readOwnVersion()}`;
  const root = await gitRoot(process.cwd());
  console.log(
    await runSetup({
      root,
      tool: parsedTool.data,
      dryRun,
      openSkill: await readOwn("./open-skill.md"),
      spec,
    }),
  );
}

/** The sign-in link of a workspace already running on the project, if its session file names one that answers. */
async function runningWorkspaceUrl(sessionFile: string): Promise<string | undefined> {
  const lookup = await readSessionFile(sessionFile);
  if (!lookup.found) return undefined;
  const connection = await connectWorkspace(lookup.session, RUNNING_CHECK_MS).catch(() => undefined);
  if (connection === undefined) return undefined;
  await connection.close();
  return `${origin(lookup.session.port)}${SESSION_PATH}${lookup.session.token}`;
}

function openBrowser(url: string) {
  const [file, ...args] = OPENERS[process.platform] ?? [];
  if (file === undefined) return;
  execFile(file, [...args, url], (error) => {
    if (error !== null) console.log("Couldn't open a browser. Open the link above instead.");
  });
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

main().catch((error: unknown) => {
  console.error(messageOf(error));
  process.exitCode = 1;
});
