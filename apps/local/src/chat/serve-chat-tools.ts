import { createRequire } from "node:module";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { gitRoot } from "../server/repo.js";
import { sessionFileFor } from "../session-file.js";
import { registerChatTools } from "./chat-tools.js";

const packageJson = z
  .object({ version: z.string() })
  .parse(createRequire(import.meta.url)("../../package.json"));
const SERVER_INFO = { name: "variants", version: packageJson.version };

/**
 * Serves the chat tools over stdio for the project Claude Code is working in. Claude Code names the project in
 * `CLAUDE_PROJECT_DIR`; elsewhere it's the folder the server starts in.
 */
export async function serveChatTools() {
  const projectDir = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
  const server = new McpServer(SERVER_INFO);
  const root = () => gitRoot(projectDir);
  registerChatTools(server, { root, sessionFile: async () => sessionFileFor(await root()) });
  await server.connect(new StdioServerTransport());
}
