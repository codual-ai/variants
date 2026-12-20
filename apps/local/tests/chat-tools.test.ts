import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { EXPLORE_COUNT_RULE, IMAGE_RULE, MAX_REFERENCE_BYTES } from "@codual/variants-core";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { gitIn, tempDir } from "../../../packages/runner/tests/helpers/repo.js";
import { registerChatTools } from "../src/chat/chat-tools.js";
import { writeSessionFile } from "../src/session-file.js";
import { fakeFacts, SCREEN_FILE, SCREEN_ID } from "./helpers/fakes.js";
import { servedWorkspace } from "./helpers/served.js";

const SETTINGS_ID = "react-native:src/SettingsScreen.tsx#SettingsScreen";
const NOT_RUNNING =
  "No Codual Variants workspace is running for this project. Say “open Codual Variants” first.";
const TRY_LAYOUTS = { screen: SCREEN_ID, text: "Try 3 paywall layouts", mode: "explore", count: 3 };

const resultSchema = z.object({
  isError: z.boolean().optional(),
  content: z.array(z.object({ type: z.literal("text"), text: z.string() })).length(1),
});

const clients: Client[] = [];
afterEach(async () => {
  await Promise.all(clients.splice(0).map((client) => client.close()));
});

/** The chat tools reading `sessionFile`, with a client connected to them in memory. */
async function chatTools(sessionFile: string, waitMs?: number) {
  const server = new McpServer({ name: "variants", version: "0.0.0" });
  const root = async () => path.dirname(sessionFile);
  registerChatTools(server, { root, sessionFile: async () => sessionFile }, waitMs);
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const client = new Client({ name: "test", version: "0.0.0" });
  await client.connect(clientSide);
  clients.push(client);
  return {
    call: async (name: string, args: Record<string, unknown> = {}) => {
      const result = resultSchema.parse(await client.callTool({ name, arguments: args }));
      return { isError: result.isError === true, text: result.content[0]!.text };
    },
  };
}

/** A served workspace with its session file written, as the `variants` command writes it. */
async function runningWorkspace(facts = fakeFacts()) {
  const served = await servedWorkspace(facts);
  const sessionFile = path.join(await tempDir(), "session.json");
  await writeSessionFile(sessionFile, served.server.session);
  return { ...served, root: path.dirname(sessionFile), tools: await chatTools(sessionFile) };
}

type Served = Awaited<ReturnType<typeof servedWorkspace>>;

/** Lets every ask so far finish, as its agent would, so the screen takes a new one. */
async function finishAll(runs: Served["runs"], snapshots: Served["snapshots"]) {
  for (const run of runs) run.finish();
  await (await snapshots()).until((snapshot) => snapshot.asks.every((ask) => ask.seconds !== null));
}

function twoScreens() {
  const facts = fakeFacts();
  const [paywall] = facts.screens();
  const settings = { id: SETTINGS_ID, name: "SettingsScreen", file: "src/SettingsScreen.tsx" };
  return { ...facts, screens: () => [paywall!, { ...paywall!, ...settings }] };
}

describe("the chat tools", () => {
  it("say what the running workspace shows: its screens, the open one and its parts", async () => {
    const { tools, origin, server } = await runningWorkspace();
    const status = await tools.call("variants_status");
    expect(status.isError).toBe(false);
    expect(JSON.parse(status.text)).toMatchObject({
      page: origin,
      project: "sample",
      screens: [{ id: SCREEN_ID, name: "PaywallScreen", kind: "screen" }],
      open: {
        screen: SCREEN_ID,
        phone: { id: "original", name: "Current" },
        parts: [
          { id: "stack-v/text", label: "Build better habits" },
          { id: "stack-v/lazy-list", label: "Middle area" },
        ],
        fixed: ["look", "text", "journey"],
      },
      variants: [{ id: "original", name: "Current", state: "built" }],
      error: null,
    });
    expect(status.text).not.toContain(server.session.token);
  });

  it("refuse an ask that leaves no room to explore, starting no run", async () => {
    const { tools, runs } = await runningWorkspace();
    const asked = await tools.call("variants_ask", { ...TRY_LAYOUTS, fixed: ["layout", "look", "text"] });
    expect(asked.isError).toBe(true);
    expect(asked.text).toContain("room to explore");
    expect(runs).toHaveLength(0);
  });

  it("ask as the page does, from the variant on the phone, holding what the user says is fixed", async () => {
    const { tools, runs, snapshots } = await runningWorkspace();
    const fixed = ["concept", "look", "text", "journey"];
    const asked = await tools.call("variants_ask", { ...TRY_LAYOUTS, fixed });
    expect(asked.isError).toBe(false);
    expect(JSON.parse(asked.text)).toMatchObject({
      ask: "run1",
      from: "original",
      variants: ["run1/1", "run1/2", "run1/3"],
      note: expect.stringMatching(
        /^Asked for 3 variants of "Current", the one on the phone in Codual Variants\./,
      ),
    });
    expect(runs[0]?.request).toMatchObject({
      mode: "explore",
      count: 3,
      ask: "Try 3 paywall layouts",
      selection: { kind: "screen", screen: SCREEN_ID },
      keep: { concept: true, layout: false, look: true, text: true, journey: true },
    });
    const shown = await (await snapshots()).until(() => true);
    expect(shown.asks[0]).toMatchObject({ from: "original", quickAsk: null });
  });

  it("ask about one part, or refine one variant", async () => {
    const { tools, runs, snapshots } = await runningWorkspace();
    await tools.call("variants_ask", { ...TRY_LAYOUTS, part: "stack-v/lazy-list" });
    expect(runs[0]?.request.selection).toEqual({
      kind: "part",
      screen: SCREEN_ID,
      part: "stack-v/lazy-list",
    });
    await finishAll(runs, snapshots);
    const refined = await tools.call("variants_ask", {
      screen: SCREEN_ID,
      text: "Bigger headline",
      mode: "refine",
    });
    expect(refined.isError).toBe(false);
    expect(runs[1]?.request).toMatchObject({
      mode: "refine",
      count: 1,
      keep: { concept: false, layout: false, look: false, text: false, journey: false },
    });
    // The refine was free for itself alone: what every explore locks stays.
    const shown = await (await snapshots()).until(() => true);
    expect(shown.fixed).toEqual(runs[0]?.request.keep);
  });

  it("send references from the project's own image files and links, and refuse any other file", async () => {
    const { tools, runs, root } = await runningWorkspace();
    const png = Buffer.from("\x89PNG\r\n\x1a\npicture", "latin1");
    await writeFile(path.join(root, "a.png"), png);
    await writeFile(path.join(root, "big.png"), Buffer.alloc(MAX_REFERENCE_BYTES + 1));
    await mkdir(path.join(root, "folder.png"));
    execFileSync("mkfifo", [path.join(root, "pipe.png")]);
    const outside = path.join(await tempDir(), "outside.png");
    await writeFile(outside, png);
    const askWith = (references: string[]) => tools.call("variants_ask", { ...TRY_LAYOUTS, references });
    expect((await askWith([outside])).text).toMatch(/outside the project/);
    for (const file of ["big.png", "folder.png", "pipe.png"]) {
      expect(await askWith([file])).toEqual({ isError: true, text: IMAGE_RULE });
    }
    expect(runs).toHaveLength(0);
    expect((await askWith(["a.png", "https://example.com"])).isError).toBe(false);
    expect(runs[0]?.request.references).toEqual([
      { kind: "image", data: png.toString("base64") },
      { kind: "link", url: "https://example.com" },
    ]);
  });

  it("open another screen first, as the page does", async () => {
    const { tools, runs } = await runningWorkspace(twoScreens());
    const asked = await tools.call("variants_ask", { ...TRY_LAYOUTS, screen: SETTINGS_ID });
    expect(asked.isError).toBe(false);
    expect(runs[0]?.request.selection).toEqual({ kind: "screen", screen: SETTINGS_ID });
    expect(JSON.parse((await tools.call("variants_status")).text).open.screen).toBe(SETTINGS_ID);
  });

  it("pass on the workspace's refusal, and refuse what it would never accept", async () => {
    const { tools, runs } = await runningWorkspace();
    const unknown = await tools.call("variants_ask", { ...TRY_LAYOUTS, screen: "nowhere" });
    expect(unknown).toMatchObject({
      isError: true,
      text: expect.stringContaining("isn't one of the project's"),
    });
    const tooMany = await tools.call("variants_ask", { ...TRY_LAYOUTS, count: 6 });
    expect(tooMany).toMatchObject({ isError: true, text: expect.stringContaining(EXPLORE_COUNT_RULE) });
    expect(tooMany.text).not.toContain("use refine");
    const one = await tools.call("variants_ask", { ...TRY_LAYOUTS, count: 1 });
    expect(one).toMatchObject({
      isError: true,
      text: expect.stringContaining(
        `${EXPLORE_COUNT_RULE} To make one change to one variant, use refine, with no count.`,
      ),
    });
    const refineMany = await tools.call("variants_ask", { ...TRY_LAYOUTS, mode: "refine" });
    expect(refineMany).toMatchObject({
      isError: true,
      text: expect.stringContaining("count is for explore"),
    });
    const nameless = await tools.call("variants_ask", { ...TRY_LAYOUTS, from: "Nowhere" });
    expect(nameless).toMatchObject({ isError: true, text: expect.stringContaining("No variant has that") });
    expect(runs).toHaveLength(0);
  });

  it("hold the workspace's Fixed when the user doesn't say what to keep", async () => {
    const { tools, runs, post } = await runningWorkspace();
    expect((await post("/api/fixed", { aspect: "look", fixed: false })).status).toBe(202);
    expect((await post("/api/fixed", { aspect: "layout", fixed: true })).status).toBe(202);
    expect((await post("/api/fixed", { aspect: "concept", fixed: true })).status).toBe(202);
    const fixed = { concept: true, layout: true, look: false, text: true, journey: true };
    expect(JSON.parse((await tools.call("variants_status")).text).open.fixed).toEqual([
      "concept",
      "layout",
      "text",
      "journey",
    ]);
    await tools.call("variants_ask", TRY_LAYOUTS);
    expect(runs[0]?.request.keep).toEqual(fixed);
  });

  it("start from the variant on the phone, and name it", async () => {
    const { tools, runs, app, snapshots, pick } = await runningWorkspace();
    await tools.call("variants_ask", { ...TRY_LAYOUTS, count: 2 });
    await runs[0]!.accept(1, { [SCREEN_FILE]: "export default function PaywallScreen() { return 7; }\n" });
    await finishAll(runs, snapshots);
    expect((await pick("run1/1")).status).toBe(202);
    const status = JSON.parse((await tools.call("variants_status")).text);
    expect(status.open.phone).toEqual({ id: "run1/1", name: "Direction 1" });
    expect(status.open.parts).toEqual([]);

    const refine = { screen: SCREEN_ID, text: "Bolder", mode: "refine" };
    const asked = await tools.call("variants_ask", refine);
    expect(JSON.parse(asked.text)).toMatchObject({
      from: "run1/1",
      note: expect.stringMatching(
        /^Asked to refine "Direction 1", the one on the phone in Codual Variants\./,
      ),
    });
    expect(runs[1]?.request.baseCommit).toBe(gitIn(app.repo, "rev-parse", "variants/run1/1"));
  });

  it("say what made each variant: an explore, a refine or a redo, and from which", async () => {
    const { tools, runs, snapshots, post } = await runningWorkspace();
    await tools.call("variants_ask", TRY_LAYOUTS);
    await runs[0]!.accept(1, { [SCREEN_FILE]: "export default function PaywallScreen() { return 8; }\n" });
    await finishAll(runs, snapshots);
    await post("/api/ask", { mode: "redo", from: "run1/1" });
    const { variants } = JSON.parse((await tools.call("variants_status")).text);
    expect(variants[0]).not.toHaveProperty("madeBy");
    expect(variants[1]).toMatchObject({ id: "run1/1", madeBy: "explore", from: "original" });
    expect(variants.at(-1)).toMatchObject({ id: "run2/1", madeBy: "redo", from: "run1/1" });
  });

  it("start from a variant the user names, leaving the phone as it is", async () => {
    const { tools, runs, pick, snapshots } = await runningWorkspace();
    await tools.call("variants_ask", { ...TRY_LAYOUTS, count: 2 });
    await runs[0]!.accept(1, { [SCREEN_FILE]: "export default function PaywallScreen() { return 8; }\n" });
    await finishAll(runs, snapshots);
    await pick("run1/1");
    const asked = await tools.call("variants_ask", { ...TRY_LAYOUTS, from: "Current" });
    expect(JSON.parse(asked.text)).toMatchObject({
      from: "original",
      note: expect.stringMatching(/^Asked for 3 variants of "Current"\./),
    });
    expect(JSON.parse((await tools.call("variants_status")).text).open.phone.id).toBe("run1/1");
  });

  it("queue an ask while one runs on the screen, rather than start a second, and say so", async () => {
    const { tools, runs } = await runningWorkspace();
    await tools.call("variants_ask", { ...TRY_LAYOUTS, count: 2 });
    const queued = JSON.parse((await tools.call("variants_ask", { ...TRY_LAYOUTS, count: 2 })).text);
    expect(queued).toMatchObject({ variants: [], note: expect.stringContaining("It's in the queue") });
    expect(runs).toHaveLength(1);
    const { queue } = JSON.parse((await tools.call("variants_status")).text);
    expect(queue).toEqual({
      asks: [expect.objectContaining({ ask: queued.ask, kind: "explore" })],
      isHeld: false,
    });
  });

  it("say why the workspace refused an ask, each time it does", async () => {
    const facts = fakeFacts();
    let isRefusing = false;
    const filesFor = facts.filesFor;
    facts.filesFor = (selection) => {
      if (isRefusing) throw new Error("Codual can't read the screen's files.");
      return filesFor(selection);
    };
    const { tools } = await runningWorkspace(facts);
    isRefusing = true;
    for (const _ of [1, 2]) {
      expect(await tools.call("variants_ask", { ...TRY_LAYOUTS })).toEqual({
        isError: true,
        text: "Codual can't read the screen's files.",
      });
    }
  });

  it("say what was asked, and why, when the last ask made nothing", async () => {
    const { tools, post, runs } = await runningWorkspace();
    expect(JSON.parse((await tools.call("variants_status")).text).emptyAsk).toBeNull();
    await tools.call("variants_ask", TRY_LAYOUTS);
    await post("/api/stop", { ask: runs[0]!.id });
    expect(JSON.parse((await tools.call("variants_status")).text).emptyAsk).toEqual({
      ask: "run1",
      text: "Try 3 paywall layouts",
      kind: "explore",
      from: "original",
      why: "Stopped before any design was ready.",
    });
  });

  it("say to check variants_status when an ask doesn't answer in time, instead of failing it", async () => {
    const { snapshots } = await servedWorkspace();
    const snapshot = await (await snapshots()).until(() => true);
    const slow = createServer((request, response) => {
      if (request.url === "/api/events") {
        response.writeHead(200, { "content-type": "text/event-stream" });
        response.write(`data: ${JSON.stringify(snapshot)}\n\n`);
      }
    }).listen(0, "127.0.0.1");
    try {
      await new Promise((resolve) => slow.once("listening", resolve));
      const sessionFile = path.join(await tempDir(), "session.json");
      await writeSessionFile(sessionFile, { port: (slow.address() as AddressInfo).port, token: "a-token" });
      const asked = await (await chatTools(sessionFile, 300)).call("variants_ask", TRY_LAYOUTS);
      expect(asked).toMatchObject({ isError: true, text: expect.stringContaining("Call variants_status") });
    } finally {
      slow.closeAllConnections();
      slow.close();
    }
  });

  it("never follow a redirect off the workspace's address", async () => {
    let isReached = false;
    const elsewhere = createServer((_, response) => {
      isReached = true;
      response.end();
    }).listen(0, "127.0.0.1");
    const redirecting = createServer((_, response) => {
      const { port } = elsewhere.address() as AddressInfo;
      response.writeHead(307, { location: `http://localhost:${port}/` }).end();
    }).listen(0, "127.0.0.1");
    try {
      await new Promise((resolve) => redirecting.once("listening", resolve));
      const sessionFile = path.join(await tempDir(), "session.json");
      const { port } = redirecting.address() as AddressInfo;
      await writeSessionFile(sessionFile, { port, token: "a-token" });
      expect(await (await chatTools(sessionFile)).call("variants_status")).toEqual({
        isError: true,
        text: NOT_RUNNING,
      });
      expect(isReached).toBe(false);
    } finally {
      redirecting.close();
      elsewhere.close();
    }
  });

  it("say to start Codual when no workspace wrote a session", async () => {
    const tools = await chatTools(path.join(await tempDir(), "session.json"));
    expect(await tools.call("variants_status")).toEqual({ isError: true, text: NOT_RUNNING });
  });

  it("say to start Codual when the session's workspace has stopped", async () => {
    const { tools, server } = await runningWorkspace();
    await server.close();
    expect(await tools.call("variants_ask", { ...TRY_LAYOUTS })).toEqual({
      isError: true,
      text: NOT_RUNNING,
    });
  });

  it("say to start Codual when the session's token isn't the workspace's", async () => {
    const { server } = await servedWorkspace();
    const sessionFile = path.join(await tempDir(), "session.json");
    await writeSessionFile(sessionFile, { ...server.session, token: "not-the-token" });
    const tools = await chatTools(sessionFile);
    expect(await tools.call("variants_status")).toEqual({ isError: true, text: NOT_RUNNING });
  });
});
