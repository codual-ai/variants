import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { z } from "zod";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const KEBAB_CASE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
// Names Claude Code keeps for its maker's own plugins and marketplaces.
const RESERVED = /^(claude|anthropic|anthropics|cc-plugin)(-|$)/;
const SKILL = "skills/variance/SKILL.md";
const OPEN_SKILL = "skills/open/SKILL.md";
const FRONTMATTER = /^---\n([\s\S]*?)\n---\n/;

const nameSchema = z
  .string()
  .regex(KEBAB_CASE)
  .refine((name) => !RESERVED.test(name));
const relativePath = z
  .string()
  .startsWith("./")
  .refine((value) => !value.split("/").includes(".."));

// The documented fields this plugin sets; strict, so a misspelled field fails here instead of being stripped.
const pluginSchema = z.strictObject({
  name: nameSchema,
  displayName: z.string().min(1),
  version: z.string().min(1),
  description: z.string().min(1),
  author: z.strictObject({ name: z.string().min(1) }),
  homepage: z.url(),
  repository: z.url(),
  license: z.string().min(1),
  keywords: z.array(z.string().min(1)),
  mcpServers: z.record(z.string(), z.strictObject({ command: z.string().min(1), args: z.array(z.string()) })),
});

const marketplaceSchema = z.strictObject({
  name: nameSchema,
  description: z.string().min(1),
  owner: z.strictObject({ name: z.string().min(1) }),
  plugins: z.array(
    z.strictObject({ name: nameSchema, source: relativePath, description: z.string().min(1) }),
  ),
});

const readJson = async (rel: string): Promise<unknown> =>
  JSON.parse(await readFile(path.join(ROOT, rel), "utf8"));

async function frontmatterOf(rel: string): Promise<string> {
  const match = FRONTMATTER.exec(await readFile(path.join(ROOT, rel), "utf8"));
  if (match?.[1] === undefined) throw new Error(`${rel} has no frontmatter.`);
  return match[1];
}

describe("the plugin for Claude Code", () => {
  it("has a manifest with the documented fields, at the published command's version", async () => {
    const plugin = pluginSchema.parse(await readJson(".claude-plugin/plugin.json"));
    const cli = z.object({ version: z.string() }).parse(await readJson("apps/local/package.json"));
    expect(plugin.name).toBe("variance");
    expect(plugin.version).toBe(cli.version);
  });

  it("starts the workspace and the chat tools from the command at the plugin's version, or VARIANCE_CLI", async () => {
    const plugin = pluginSchema.parse(await readJson(".claude-plugin/plugin.json"));
    const cli = z.object({ name: z.string() }).parse(await readJson("apps/local/package.json"));
    const pinned = `\${VARIANCE_CLI:-${cli.name}@${plugin.version}}`;
    expect(plugin.mcpServers).toEqual({ variance: { command: "npx", args: ["-y", pinned, "mcp"] } });
    expect(await readFile(path.join(ROOT, OPEN_SKILL), "utf8")).toContain(`npx -y "${pinned}"`);
  });

  it("is listed in the repository's marketplace, from the repository root", async () => {
    const marketplace = marketplaceSchema.parse(await readJson(".claude-plugin/marketplace.json"));
    expect(marketplace.plugins).toHaveLength(1);
    const [entry] = marketplace.plugins;
    const plugin = pluginSchema.parse(await readJson(path.join(entry!.source, ".claude-plugin/plugin.json")));
    expect(entry!.name).toBe(plugin.name);
  });

  it("opens with /variance:open, and keeps the run workflow skill out of the user's commands", async () => {
    const open = await frontmatterOf(OPEN_SKILL);
    expect(open).toMatch(/^name: open$/m);
    expect(open).toMatch(/^description: .*\/variance:open.*"open Variance"/m);
    const run = await frontmatterOf(SKILL);
    expect(run).toMatch(/^name: variance$/m);
    expect(run).toMatch(/^user-invocable: false$/m);
    expect(await readFile(path.join(ROOT, SKILL), "utf8")).not.toContain("variance_status");
    await expect(stat(path.join(ROOT, "commands"))).rejects.toThrow();
  });
});
