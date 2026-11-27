import { randomBytes, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import type { Run, ToolServer } from "@codual/variants-runner";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { registerTools } from "./tools.js";

const HOST = "127.0.0.1";
const MCP_PATH = "/mcp";
const TOKEN_BYTES = 32;
const SERVER_INFO = {
  name: "variants-run",
  version: z.object({ version: z.string() }).parse(createRequire(import.meta.url)("../package.json")).version,
};

export interface ServedRun {
  server: ToolServer;
  close(): Promise<void>;
}

/**
 * Serves the run's tools over MCP on a local port, to the holder of a fresh bearer token only. Requests from a
 * browser (an Origin header) or for another host name are refused, so a web page can't reach the tools.
 */
export async function serveRun(run: Run): Promise<ServedRun> {
  const token = randomBytes(TOKEN_BYTES).toString("base64url");
  const http = createServer((request, response) => {
    const refusal = refusalOf(request, token, http.address());
    if (refusal !== undefined) {
      response.writeHead(refusal.status).end(refusal.message);
      return;
    }
    void handle(run, request, response);
  });
  await new Promise<void>((resolve, reject) => {
    http.once("error", reject);
    http.listen(0, HOST, resolve);
  });
  const port = portOf(http.address());
  return {
    server: { url: `http://${HOST}:${port}${MCP_PATH}`, token },
    close: () =>
      new Promise((resolve) => {
        http.close(() => resolve());
        http.closeAllConnections();
      }),
  };
}

function refusalOf(
  request: IncomingMessage,
  token: string,
  address: string | AddressInfo | null,
): { status: number; message: string } | undefined {
  if (request.url !== MCP_PATH) return { status: 404, message: "Not found." };
  // Each call is one JSON request and response; no event stream stays open.
  if (request.method !== "POST") return { status: 405, message: "Only POST is supported." };
  if (request.headers.host !== `${HOST}:${portOf(address)}` || request.headers.origin !== undefined) {
    return { status: 403, message: "Only local agents can use these tools." };
  }
  if (!sameSecret(request.headers.authorization ?? "", `Bearer ${token}`)) {
    return { status: 401, message: "Missing or wrong token." };
  }
  return undefined;
}

const portOf = (address: string | AddressInfo | null) =>
  typeof address === "object" && address !== null ? address.port : undefined;

function sameSecret(given: string, expected: string): boolean {
  const [left, right] = [Buffer.from(given), Buffer.from(expected)];
  return left.length === right.length && timingSafeEqual(left, right);
}

// Each request gets its own server and transport, so no session state can leak between calls.
async function handle(run: Run, request: IncomingMessage, response: ServerResponse) {
  const server = new McpServer(SERVER_INFO);
  registerTools(server, run);
  const transport = new StreamableHTTPServerTransport({ enableJsonResponse: true });
  response.on("close", () => void Promise.all([transport.close(), server.close()]));
  try {
    await server.connect(transport);
    await transport.handleRequest(request, response);
  } catch (error) {
    if (!response.headersSent) response.writeHead(500);
    response.end(error instanceof Error ? error.message : String(error));
  }
}
