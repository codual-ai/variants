/** Where the agent reaches Codual's tools: a local MCP endpoint and the run's bearer token. */
export interface ToolServer {
  url: string;
  token: string;
}

export interface AgentJob {
  /** A fixed instruction; the ask and the app's content reach the agent only through the tools, as data. */
  instruction: string;
  /** The folder holding the run's worktrees, where the agent works. */
  runDir: string;
  /** Each variant's worktree, by absolute path: the only folders the agent may read or write. */
  worktrees: readonly string[];
  server: ToolServer;
}

/** A program and its argument array (never a shell string), and config files to write into the run folder first. */
export interface AgentCommand {
  file: string;
  args: readonly string[];
  env: Readonly<Record<string, string>>;
  files: readonly { path: string; text: string }[];
}

/**
 * A quick command that shows whether the agent is installed and, where it can tell, signed in; and the command
 * that signs it in.
 */
export interface ReadyCheck {
  readonly file: string;
  readonly args: readonly string[];
  readonly signIn: string;
  /** What the check prints when the agent isn't signed in; absent when it can't tell. */
  readonly signedOut?: RegExp;
  /** Variables that sign the agent in by themselves, which its check doesn't count: when one is set, it's signed in. */
  readonly keyVariables?: readonly string[];
}

/** One coding agent's command line. Every adapter starts the agent non-interactively in `job.runDir`. */
export interface AgentAdapter {
  readonly name: string;
  readonly readyCheck: ReadyCheck;
  /** Whether the agent's own sandbox or permissions keep it to the run folder. Unsandboxed agents are opt-in. */
  readonly sandboxed: boolean;
  /**
   * The inherited environment variables the agent needs, such as its login: exact names, or prefixes ending in
   * `_`. Nothing else from Codual's environment reaches it.
   */
  readonly passEnv: readonly string[];
  command(job: AgentJob): AgentCommand;
  /** A search, run in an empty folder, with only web search and fetch; absent when the agent can't do one. */
  search?(instruction: string): Omit<AgentCommand, "files">;
  /** A question about the project in `root`, run in an empty folder, only reading files; absent when it can't. */
  read?(instruction: string, root: string): Omit<AgentCommand, "files">;
}

// Distinct from the user's installed `variants` server, so a run's config never merges into it.
const SERVER_NAME = "variants-run";
/** The tools Codual's MCP server offers, by the names agents are allowed to call. */
export const TOOL_NAMES = [
  "get_context",
  "reply_to_ask",
  "plan_variants",
  "submit_variant",
  "list_tree",
] as const;
const TOKEN_VARIABLE = "VARIANTS_MCP_TOKEN";
const CLAUDE_MCP_CONFIG = "variants-mcp.json";
const CLAUDE_SETTINGS = "variants-claude-settings.json";
const CURSOR_CONFIG = ".cursor/mcp.json";
const CLAUDE_FILE_TOOLS = ["Read", "Edit", "Write"] as const;
// ToolSearch only finds tools the session already has; without it, Claude Code may defer Codual's MCP tools.
const CLAUDE_TOOLS = [...CLAUDE_FILE_TOOLS, "ToolSearch"] as const;
// A second layer: denied in the settings too, should a Claude Code version not honor `--tools`.
const CLAUDE_DENIED_TOOLS = ["Bash", "WebFetch", "WebSearch", "NotebookEdit"] as const;
const CLAUDE_WEB_TOOLS = ["WebSearch", "WebFetch"] as const;
const CLAUDE_READ_TOOLS = ["Read", "Grep", "Glob"] as const;
const CODEX_SEARCH_OFF = ["shell_tool", "unified_exec", "apps", "browser_use", "computer_use"] as const;

const mcpServers = (server: ToolServer, transport: Record<string, string>) =>
  JSON.stringify({
    mcpServers: {
      [SERVER_NAME]: { ...transport, url: server.url, headers: { Authorization: `Bearer ${server.token}` } },
    },
  });

/**
 * Claude Code permission rules: file tools only inside the worktrees, by absolute path (`//` starts an absolute
 * path in a rule), Codual's tools, and nothing else. They go in a settings file rather than `--allowedTools`,
 * which splits its values on spaces and commas, so a path with either couldn't be written there.
 */
function claudeSettings(worktrees: readonly string[]): string {
  const files = worktrees.flatMap((worktree) => CLAUDE_FILE_TOOLS.map((tool) => `${tool}(/${worktree}/**)`));
  const tools = TOOL_NAMES.map((tool) => `mcp__${SERVER_NAME}__${tool}`);
  return JSON.stringify({ permissions: { allow: [...files, ...tools], deny: [...CLAUDE_DENIED_TOOLS] } });
}

/**
 * Claude Code in print mode with only the file tools and Codual's tools in the session (`--tools` drops every
 * other built-in, so scheduling, subagents and the web aren't even offered). `dontAsk` denies whatever the settings
 * don't allow: it reads and edits only inside the worktrees, and has no shell.
 */
export const claudeCode: AgentAdapter = {
  name: "claude-code",
  readyCheck: {
    file: "claude",
    args: ["auth", "status"],
    signIn: "claude auth login",
    signedOut: /"loggedIn":\s*false/,
  },
  sandboxed: true,
  passEnv: ["ANTHROPIC_", "CLAUDE_", "XDG_CONFIG_HOME"],
  command: ({ instruction, worktrees, server }) => ({
    file: "claude",
    args: [
      "-p",
      instruction,
      "--mcp-config",
      CLAUDE_MCP_CONFIG,
      "--strict-mcp-config",
      "--tools",
      CLAUDE_TOOLS.join(","),
      // Only these settings: the user's own allow rules would otherwise merge in and could permit edits elsewhere.
      "--setting-sources",
      "project",
      "--settings",
      CLAUDE_SETTINGS,
      "--permission-mode",
      "dontAsk",
      "--output-format",
      "stream-json",
      "--verbose",
    ],
    env: {},
    files: [
      { path: CLAUDE_MCP_CONFIG, text: mcpServers(server, { type: "http" }) },
      { path: CLAUDE_SETTINGS, text: claudeSettings(worktrees) },
    ],
  }),
  search: (instruction) => ({
    file: "claude",
    args: [
      "-p",
      instruction,
      "--strict-mcp-config",
      "--tools",
      CLAUDE_WEB_TOOLS.join(","),
      "--setting-sources",
      "project",
      "--settings",
      JSON.stringify({
        permissions: { allow: CLAUDE_WEB_TOOLS, deny: [...CLAUDE_FILE_TOOLS, "Bash", "NotebookEdit"] },
      }),
      "--permission-mode",
      "dontAsk",
      "--output-format",
      "text",
    ],
    env: {},
  }),
  read: (instruction, root) => ({
    file: "claude",
    args: [
      "-p",
      instruction,
      "--strict-mcp-config",
      "--tools",
      CLAUDE_READ_TOOLS.join(","),
      "--setting-sources",
      "project",
      "--settings",
      JSON.stringify({
        permissions: {
          // Two slashes start an absolute path.
          allow: CLAUDE_READ_TOOLS.map((tool) => `${tool}(/${root}/**)`),
          deny: [...CLAUDE_DENIED_TOOLS, "Edit", "Write"],
        },
      }),
      "--permission-mode",
      "dontAsk",
      "--output-format",
      "text",
    ],
    env: {},
  }),
};

/**
 * Codex's non-interactive mode, sandboxed to writing inside the run folder. It keeps a shell inside that sandbox;
 * the check on submit, not the sandbox, decides what a variant may change.
 */
export const codex: AgentAdapter = {
  name: "codex",
  readyCheck: {
    file: "codex",
    args: ["login", "status"],
    signIn: "codex login",
    signedOut: /^Not logged in/m,
    keyVariables: ["CODEX_API_KEY", "OPENAI_API_KEY"],
  },
  sandboxed: true,
  passEnv: ["OPENAI_", "CODEX_"],
  command: ({ instruction, runDir, server }) => ({
    file: "codex",
    args: [
      "exec",
      "--cd",
      runDir,
      "--sandbox",
      "workspace-write",
      "--skip-git-repo-check",
      "--ephemeral",
      "--json",
      // The user's config may add writable folders, such as the repo itself; only the run folder stays writable.
      "-c",
      "sandbox_workspace_write.writable_roots=[]",
      "-c",
      `mcp_servers.${SERVER_NAME}.url=${JSON.stringify(server.url)}`,
      "-c",
      `mcp_servers.${SERVER_NAME}.bearer_token_env_var=${JSON.stringify(TOKEN_VARIABLE)}`,
      instruction,
    ],
    env: { [TOKEN_VARIABLE]: server.token },
    files: [],
  }),
  // Only live web search: no shell, apps, browser or the user's MCP servers, in a read-only sandbox should a
  // Codex version keep a shell. It prints only its answer.
  search: (instruction) => ({
    file: "codex",
    args: [
      "exec",
      "--sandbox",
      "read-only",
      "--skip-git-repo-check",
      "--ephemeral",
      ...CODEX_SEARCH_OFF.flatMap((feature) => ["--disable", feature]),
      "-c",
      "mcp_servers={}",
      "-c",
      'web_search="live"',
      instruction,
    ],
    env: {},
  }),
  // It reads files through its shell, which the sandbox keeps from writing and from the network.
  read: (instruction) => ({
    file: "codex",
    args: [
      "exec",
      "--sandbox",
      "read-only",
      "--skip-git-repo-check",
      "--ephemeral",
      "-c",
      "mcp_servers={}",
      "-c",
      'web_search="disabled"',
      instruction,
    ],
    env: {},
  }),
};

/**
 * Experimental and unsandboxed: Cursor's agent CLI in print mode, reading Codual's server from the run folder's
 * Cursor config. `--force` lets it run any command anywhere as you, so it only starts when the caller passes
 * `allowUnsandboxedAgent`. Its flags are unverified against a real run.
 */
export const cursor: AgentAdapter = {
  name: "cursor",
  readyCheck: { file: "cursor-agent", args: ["--version"], signIn: "cursor-agent login" },
  sandboxed: false,
  passEnv: ["CURSOR_"],
  command: ({ instruction, server }) => ({
    file: "cursor-agent",
    args: ["--print", "--force", "--approve-mcps", "--output-format", "stream-json", instruction],
    env: {},
    files: [{ path: CURSOR_CONFIG, text: mcpServers(server, {}) }],
  }),
};

/** The agents a run offers by default: only those that keep themselves to the run folder. */
export const DEFAULT_AGENTS: readonly AgentAdapter[] = [claudeCode, codex];
