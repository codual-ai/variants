import { readFile } from "node:fs/promises";
import { request } from "node:http";
import path from "node:path";
import { TOOL_NAMES } from "@codual/variants-runner";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterEach, describe, expect, it } from "vitest";
import { SKILL } from "../../runner/tests/helpers/agent.js";
import {
  direction,
  LAYOUT_PLAN,
  LAYOUTS,
  startRun,
  statusOf,
  writeVariant,
} from "../../runner/tests/helpers/runs.js";
import { SCREEN_FILE, screenSource } from "../../runner/tests/helpers/screen.js";
import { type ServedRun, serveRun } from "../src/index.js";
import { fakeAgent } from "./helpers/agent.js";

const NOTE = "The plans now sit side by side, so people can compare them at a glance.";
const submit = (variant: number) => ({ tool: "submit_variant", arguments: { variant, note: NOTE } });

const TEST_VERSION = "9.8.7-test";
const served: ServedRun[] = [];
afterEach(async () => {
  await Promise.all(served.splice(0).map((server) => server.close()));
});

async function servedRun(options: Parameters<typeof startRun>[3] = {}) {
  const started = await startRun({}, undefined, undefined, options);
  const tools = await serveRun(started.run, TEST_VERSION);
  served.push(tools);
  return { ...started, tools };
}

async function connect({ url, token }: { url: string; token: string }) {
  const client = new Client({ name: "test", version: "0.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(url), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  );
  return client;
}

const textOf = (result: Awaited<ReturnType<Client["callTool"]>>) =>
  (result.content as { type: string; text: string }[])[0]?.text ?? "";

describe("Codual's MCP tools", () => {
  it("offers exactly its tools, each with a strict input schema, under the version it was given", async () => {
    const { tools } = await servedRun();
    const client = await connect(tools.server);
    expect(client.getServerVersion()?.version).toBe(TEST_VERSION);
    const { tools: listed } = await client.listTools();
    expect(listed.map((tool) => tool.name)).toEqual([...TOOL_NAMES]);
    for (const tool of listed) expect(tool.inputSchema).toMatchObject({ additionalProperties: false });
    await client.close();
  });

  it("refuses requests without the token, from a browser, or for another host", async () => {
    const { tools } = await servedRun();
    const post = (headers: Record<string, string>) =>
      new Promise<{ status: number | undefined }>((resolve, reject) => {
        const headed = {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          ...headers,
        };
        request(tools.server.url, { method: "POST", headers: headed }, (response) => {
          response.resume();
          resolve({ status: response.statusCode });
        })
          .on("error", reject)
          .end("{}");
      });
    const bearer = { Authorization: `Bearer ${tools.server.token}` };
    expect((await post({})).status).toBe(401);
    expect((await post({ Authorization: "Bearer wrong" })).status).toBe(401);
    expect((await post({ ...bearer, Origin: "https://example.com" })).status).toBe(403);
    expect((await post({ ...bearer, Host: "evil.example" })).status).toBe(403);
    expect((await post(bearer)).status).not.toBe(401);
    expect((await fetch(tools.server.url, { headers: bearer })).status).toBe(405);
  });

  it("refuses paths and unknown fields, so an agent can only name its variant by number", async () => {
    const { tools } = await servedRun();
    const client = await connect(tools.server);
    for (const wrong of [{ variant: 1, path: "../../elsewhere" }, { variant: 12 }, { variant: "1" }]) {
      const args = { note: NOTE, ...wrong };
      const result = await client.callTool({ name: "submit_variant", arguments: args });
      expect(result.isError).toBe(true);
      expect(textOf(result)).toMatch(/validation/i);
    }
    await client.close();
  });

  it("takes a short reply to an ask instead of a plan", async () => {
    const { run, tools } = await servedRun();
    const client = await connect(tools.server);
    const reply = (text: string) => client.callTool({ name: "reply_to_ask", arguments: { reply: text } });
    expect((await reply(" ")).isError).toBe(true);
    expect((await reply("x".repeat(301))).isError).toBe(true);
    expect(run.reply).toBeUndefined();
    expect((await reply("What would you like to change?")).isError).toBeFalsy();
    expect(run.reply).toBe("What would you like to change?");
    await client.close();
  });

  it("asks for a concept, a one-sentence bet and a hierarchy with each direction", async () => {
    const { tools } = await servedRun();
    const client = await connect(tools.server);
    const { tools: listed } = await client.listTools();
    const plan = JSON.stringify(listed.find((tool) => tool.name === "plan_variants")?.inputSchema);
    for (const field of ["concept", "bet", "hierarchy", "first", "action", "order"]) {
      expect(plan).toContain(`"${field}"`);
    }
    const directions = LAYOUT_PLAN.directions.map(({ bet: _bet, ...rest }) => rest);
    const result = await client.callTool({ name: "plan_variants", arguments: { directions } });
    expect(result.isError).toBe(true);
    await client.close();
  });

  it("hands over the ask as user data, apart from Codual's rules and the reference examples", async () => {
    const { tools } = await servedRun();
    const client = await connect(tools.server);
    const context = JSON.parse(textOf(await client.callTool({ name: "get_context", arguments: {} })));
    expect(context).toMatchObject({
      note: expect.stringContaining("userData"),
      userData: {
        ask: "Make the plans easier to compare.",
        files: [SCREEN_FILE],
        startsFrom: { id: "root", concept: null },
      },
      examples: [],
      variants: [{ number: 1, folder: "variant-1", label: null, state: "drafting" }, {}, {}],
    });
    expect(context.userData).not.toHaveProperty("examples");
    await client.close();
  });

  it("hands the first submit that passes its preview as a picture, and the next none", async () => {
    const png = new Uint8Array([137, 80, 78, 71]);
    const { run, tools } = await servedRun({ preview: async () => ({ png }) });
    run.plan(LAYOUT_PLAN);
    await writeVariant(run, 1, { [SCREEN_FILE]: screenSource(LAYOUTS[1]) });
    const client = await connect(tools.server);
    const submitFirst = () =>
      client.callTool({ name: "submit_variant", arguments: { variant: 1, note: NOTE } });
    const first = await submitFirst();
    expect(JSON.parse(textOf(first))).toMatchObject({
      accepted: false,
      review: { checklist: expect.any(Array) },
    });
    expect(first.content).toContainEqual({ type: "image", data: "iVBORw==", mimeType: "image/png" });
    const second = await submitFirst();
    expect(JSON.parse(textOf(second))).toEqual({ accepted: true });
    expect(second.content).toHaveLength(1);
    expect(run.tree.variants.find(({ id }) => id.endsWith("/1"))?.summary).toBe(NOTE);
    await client.close();
  });
});

describe("a fake agent answering an ask end to end", () => {
  it("drafts, gets rejections it can fix, and ends with checked variants in the tree", async () => {
    const { run, tools, events } = await servedRun();
    const screen = (variant: 1 | 2 | 3, layout = LAYOUTS[variant]) => ({
      write: { variant, files: { [SCREEN_FILE]: screenSource(layout) } },
    });
    const agent = fakeAgent([
      { tool: "get_context" },
      { tool: "plan_variants", arguments: LAYOUT_PLAN },
      screen(1),
      submit(1),
      screen(2, LAYOUTS[1]),
      submit(2),
      screen(2),
      submit(2),
      { write: { variant: 3, files: { ".github/workflows/ci.yml": "on: push" } } },
      submit(3),
      { tool: "list_tree" },
    ]);
    expect(await run.startAgent(agent, tools.server, { skill: SKILL }).done).toEqual({
      outcome: "exited",
      code: 0,
    });
    const results = (await readFile(path.join(run.dir, "agent.log"), "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    expect(results.map((result) => [result.tool, result.isError])).toEqual([
      ["get_context", false],
      ["plan_variants", false],
      ["submit_variant", false],
      ["submit_variant", false],
      ["submit_variant", false],
      ["submit_variant", false],
      ["list_tree", false],
    ]);
    expect(JSON.parse(results[3].text)).toMatchObject({
      accepted: false,
      reasons: [expect.stringContaining('"Cards"')],
    });
    expect(JSON.parse(results[5].text)).toMatchObject({ accepted: false, retriesLeft: 2 });
    expect([1, 2, 3].map((number) => statusOf(run, number as 1 | 2 | 3)?.state)).toEqual([
      "accepted",
      "accepted",
      "failed",
    ]);
    expect(events.filter((event) => event.type === "accepted")).toHaveLength(2);
  });
});

describe("a fake agent replacing a variant rejected for good", () => {
  it("is told about the replacement, drafts it, and still delivers the 3 variants asked for", async () => {
    const { run, tools } = await servedRun();
    const screen = (variant: 1 | 2 | 4, layout: (typeof LAYOUTS)[1]) => ({
      write: { variant, files: { [SCREEN_FILE]: screenSource(layout) } },
    });
    const replacement = direction("Grid", "Side by side", [
      { aspect: "layout", name: "plans", value: "grid" },
      { aspect: "layout", name: "header", value: "stack" },
    ]);
    const agent = fakeAgent([
      { tool: "plan_variants", arguments: LAYOUT_PLAN },
      screen(1, LAYOUTS[1]),
      submit(1),
      screen(2, LAYOUTS[2]),
      submit(2),
      { write: { variant: 3, files: { ".github/workflows/ci.yml": "on: push" } } },
      submit(3),
      submit(3),
      submit(3),
      { tool: "plan_variants", arguments: { variant: 4, directions: [replacement] } },
      screen(4, LAYOUTS[3]),
      submit(4),
    ]);
    await run.startAgent(agent, tools.server, { skill: SKILL }).done;
    const results = (await readFile(path.join(run.dir, "agent.log"), "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    expect(results.every((result) => !result.isError)).toBe(true);
    expect(JSON.parse(results[5].text)).toMatchObject({
      retriesLeft: 0,
      replacement: { variant: 4, folder: "variant-4", next: expect.stringContaining("plan_variants") },
    });
    expect(JSON.parse(results.at(-1).text)).toEqual({ accepted: true });
    expect(run.variants.filter((variant) => variant.status.state === "accepted")).toHaveLength(3);
  });
});

describe("references in get_context", () => {
  it("shows the agent each reference image as a picture and each link by URL", async () => {
    const png = Buffer.from("\x89PNG\r\n\x1a\npicture", "latin1").toString("base64");
    const references = [
      { kind: "image", data: png },
      { kind: "link", url: "https://example.com/pricing" },
    ] as const;
    const { run } = await startRun({ references: [...references] });
    const tools = await serveRun(run, TEST_VERSION);
    served.push(tools);
    const client = await connect(tools.server);
    const result = await client.callTool({ name: "get_context", arguments: {} });
    const [context, ...rest] = result.content as { type: string; text?: string; data?: string }[];
    expect(JSON.parse(context?.text ?? "").userData.references).toEqual([
      { number: 1, image: true },
      { number: 2, url: "https://example.com/pricing" },
    ]);
    expect(rest).toEqual([
      { type: "text", text: "Reference 1:" },
      { type: "image", data: png, mimeType: "image/png" },
    ]);
    await client.close();
  });
});
