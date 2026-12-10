import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { gitRoot } from "../server/repo.js";
import { sessionFileFor } from "../session-file.js";
import { registerChatTools } from "./chat-tools.js";

/**
 * Serves the chat tools over stdio for the project Claude Code is working in. Claude Code names the project in
 * `CLAUDE_PROJECT_DIR`; elsewhere it's the folder the server starts in.
 */
export async function serveChatTools(version: string) {
  const projectDir = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
  const server = new McpServer({ name: "variants", version });
  const root = () => gitRoot(projectDir);
  registerChatTools(server, { root, sessionFile: async () => sessionFileFor(await root()) });
  await server.connect(new StdioServerTransport());
}
