// A stand-in for a coding agent: it follows the steps in FAKE_AGENT_STEPS, writing files in the run folder and
// calling Variance's tools over MCP, and prints each tool result as one JSON line.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const steps = JSON.parse(process.env.FAKE_AGENT_STEPS ?? "[]");
const transport = new StreamableHTTPClientTransport(new URL(process.env.FAKE_AGENT_URL ?? ""), {
  requestInit: { headers: { Authorization: `Bearer ${process.env.FAKE_AGENT_TOKEN}` } },
});
const client = new Client({ name: "fake-agent", version: "0.0.0" });
await client.connect(transport);
for (const step of steps) {
  if (step.write !== undefined) {
    for (const [rel, text] of Object.entries(step.write.files)) {
      const location = path.join(`variant-${step.write.variant}`, rel);
      await mkdir(path.dirname(location), { recursive: true });
      await writeFile(location, text);
    }
  } else {
    const result = await client.callTool({ name: step.tool, arguments: step.arguments ?? {} });
    console.log(
      JSON.stringify({ tool: step.tool, isError: result.isError === true, text: result.content[0].text }),
    );
  }
}
await client.close();
