import { chmod, lstat, readdir, readFile, stat, symlink } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseToml } from "smol-toml";
import { describe, expect, it } from "vitest";
import { tempDir, writeFiles } from "../../../packages/runner/tests/helpers/repo.js";
import { projectOpenSkill, runSetup, type SetupTool } from "../src/setup/setup.js";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const OPEN_SKILL = await readFile(path.join(ROOT, "skills/open/SKILL.md"), "utf8");
const SKILL_FILE = ".agents/skills/variants-open/SKILL.md";
const SPEC = "@codual/variants@1.2.3";
const SERVER = { command: "npx", args: ["-y", SPEC, "mcp"] };
const FRONTMATTER_END = "\n---\n";
const MARKER = "<!-- Written by `variants setup` 1.2.3,";
const isPosix = process.platform !== "win32";
const CRLF = "\r\n";
const BARE_LF = /(?<!\r)\n/;

interface ToolCase {
  readonly tool: SetupTool;
  readonly file: string;
  readonly entry: unknown;
  readonly withOther: string;
  readonly unparseable: string;
  readonly different: string;
  /** A config holding the server an earlier setup wrote for `spec`, between the user's own lines. */
  readonly earlier: (spec: string) => string;
  readonly servers: (text: string) => Record<string, unknown>;
}

const CASES: readonly ToolCase[] = [
  {
    tool: "codex",
    file: ".codex/config.toml",
    entry: { ...SERVER, startup_timeout_sec: 60 },
    withOther: '# my settings\nmodel = "o3"\n\n[mcp_servers.docs]\ncommand = "docs-mcp"\n',
    unparseable: "[mcp_servers\n",
    different: '[mcp_servers.variants]\ncommand = "variants"\nargs = ["mcp"]\n',
    earlier: (spec) =>
      `# mine\n[mcp_servers.variants]\ncommand = "npx"\nargs = ["-y", "${spec}", "mcp"]\n\n# docs\n[mcp_servers.docs]\ncommand = "docs-mcp"\n`,
    servers: (text) => JSON.parse(JSON.stringify(parseToml(text))).mcp_servers,
  },
  {
    tool: "cursor",
    file: ".cursor/mcp.json",
    entry: { type: "stdio", ...SERVER },
    withOther: '{ "theme": "dark", "mcpServers": { "docs": { "command": "docs-mcp" } } }\n',
    unparseable: '{ "mcpServers": ',
    different: '{ "mcpServers": { "variants": { "command": "variants", "args": ["mcp"] } } }\n',
    earlier: (spec) =>
      JSON.stringify({
        mcpServers: {
          variants: { type: "stdio", command: "npx", args: ["-y", spec, "mcp"] },
          docs: { command: "docs-mcp" },
        },
      }),
    servers: (text) => JSON.parse(text).mcpServers,
  },
];

const setUp = (root: string, tool: SetupTool) =>
  runSetup({ root, tool, dryRun: false, openSkill: OPEN_SKILL, spec: SPEC });
const preview = (root: string, tool: SetupTool) =>
  runSetup({ root, tool, dryRun: true, openSkill: OPEN_SKILL, spec: SPEC });

const read = (root: string, file: string) => readFile(path.join(root, file), "utf8");

const expectMissing = (root: string, file: string) =>
  expect(read(root, file)).rejects.toMatchObject({ code: "ENOENT" });

describe.each(CASES)("setting up $tool", (toolCase) => {
  const { tool, file, entry, withOther, unparseable, different, earlier, servers } = toolCase;

  it("registers the chat server and installs the open skill in a fresh project", async () => {
    const root = await tempDir();
    const output = await setUp(root, tool);
    expect(servers(await read(root, file))).toEqual({ variants: entry });
    expect(await read(root, SKILL_FILE)).toBe(projectOpenSkill(OPEN_SKILL, SPEC));
    expect(output).toContain(`Created ${file}.`);
  });

  it("keeps the user's other entries and settings", async () => {
    const root = await tempDir();
    await writeFiles(root, { [file]: withOther });
    await setUp(root, tool);
    const text = await read(root, file);
    expect(servers(text)).toEqual({ ...servers(withOther), variants: entry });
    if (tool === "codex") expect(text.startsWith(withOther)).toBe(true);
    else expect(JSON.parse(text).theme).toBe("dark");
  });

  it("changes nothing when it's already set up", async () => {
    const root = await tempDir();
    await writeFiles(root, { [file]: withOther });
    await setUp(root, tool);
    const first = await read(root, file);
    const output = await setUp(root, tool);
    expect(await read(root, file)).toBe(first);
    expect(output).toContain(`${file} is already set up.`);
    expect(output).toContain(`${SKILL_FILE} is already set up.`);
  });

  it("refuses a config it can't parse, writing nothing", async () => {
    const root = await tempDir();
    await writeFiles(root, { [file]: unparseable });
    await expect(setUp(root, tool)).rejects.toThrow(`Couldn't read ${file}`);
    expect(await read(root, file)).toBe(unparseable);
    await expectMissing(root, SKILL_FILE);
  });

  it.each(["@codual/variants@1.0.0", "/home/dev/variants/apps/local"])(
    "upgrades the server an earlier setup wrote for %s in place",
    async (spec) => {
      const root = await tempDir();
      await writeFiles(root, { [file]: earlier(spec) });
      const output = await setUp(root, tool);
      const from = spec.replace("@codual/variants@", "");
      expect(output).toContain(`Updated Codual Variants from ${from} to 1.2.3 in ${file}.`);
      const text = await read(root, file);
      expect(servers(text)).toEqual({ docs: { command: "docs-mcp" }, variants: entry });
      if (tool === "codex")
        expect(text).toMatch(/^# mine\n\[mcp_servers\.variants\]\n[^#]*\n\n# docs\n\[mcp_servers\.docs\]/);
    },
  );

  it("leaves a newer version an earlier setup wrote as it is", async () => {
    const root = await tempDir();
    await writeFiles(root, { [file]: earlier("@codual/variants@1.10.0") });
    const output = await setUp(root, tool);
    expect(output).toContain(
      `${file} already has a newer version of Codual Variants (1.10.0), so setup left it as is.`,
    );
    expect(await read(root, file)).toBe(earlier("@codual/variants@1.10.0"));
  });

  it("refuses a Codual Variants server setup didn't write instead of replacing it", async () => {
    const root = await tempDir();
    await writeFiles(root, { [file]: different });
    await expect(setUp(root, tool)).rejects.toThrow(
      `${file} already has a “variants” server that setup didn't add`,
    );
    expect(await read(root, file)).toBe(different);
  });

  it("prints what it would write with --dry-run, writing nothing", async () => {
    const root = await tempDir();
    await writeFiles(root, { [file]: withOther });
    const output = await preview(root, tool);
    expect(output).toContain(`Would update ${file}:\n`);
    expect(output).toContain(`Would create ${SKILL_FILE}:\n${projectOpenSkill(OPEN_SKILL, SPEC)}`);
    expect(await read(root, file)).toBe(withOther);
    await expectMissing(root, SKILL_FILE);
  });
});

describe("the Cursor config", () => {
  it("keeps the file's indentation", async () => {
    const root = await tempDir();
    const docs = { docs: { command: "docs-mcp" } };
    await writeFiles(root, { ".cursor/mcp.json": JSON.stringify({ mcpServers: docs }, null, 4) });
    await setUp(root, "cursor");
    const expected = { mcpServers: { ...docs, variants: { type: "stdio", ...SERVER } } };
    expect(await read(root, ".cursor/mcp.json")).toBe(`${JSON.stringify(expected, null, 4)}\n`);
  });

  it("keeps the file's CRLF line endings", async () => {
    const root = await tempDir();
    await writeFiles(root, { ".cursor/mcp.json": '{\r\n  "mcpServers": {}\r\n}\r\n' });
    await setUp(root, "cursor");
    const text = await read(root, ".cursor/mcp.json");
    expect(text).toContain(CRLF);
    expect(text).not.toMatch(BARE_LF);
  });
});

describe("writing a config", () => {
  it.runIf(isPosix)("keeps its mode and leaves no temporary file beside it", async () => {
    const root = await tempDir();
    await writeFiles(root, { ".cursor/mcp.json": "{}\n" });
    await chmod(path.join(root, ".cursor/mcp.json"), 0o640);
    await setUp(root, "cursor");
    expect((await stat(path.join(root, ".cursor/mcp.json"))).mode & 0o777).toBe(0o640);
    expect(await readdir(path.join(root, ".cursor"))).toEqual(["mcp.json"]);
  });

  it.runIf(isPosix)("writes through a symlink to the file it points at", async () => {
    const root = await tempDir();
    await writeFiles(root, { "shared/mcp.json": "{}\n" });
    await writeFiles(root, { ".cursor/.keep": "" });
    await symlink(path.join(root, "shared/mcp.json"), path.join(root, ".cursor/mcp.json"));
    await setUp(root, "cursor");
    expect(JSON.parse(await read(root, "shared/mcp.json")).mcpServers.variants.command).toBe("npx");
    expect((await lstat(path.join(root, ".cursor/mcp.json"))).isSymbolicLink()).toBe(true);
  });
});

describe("the Codex config", () => {
  it("refuses one whose servers are an inline table it can't extend", async () => {
    const root = await tempDir();
    const inline = 'mcp_servers = { docs = { command = "docs-mcp" } }\n';
    await writeFiles(root, { ".codex/config.toml": inline });
    await expect(setUp(root, "codex")).rejects.toThrow("Add it by hand");
    expect(await read(root, ".codex/config.toml")).toBe(inline);
  });

  it("upgrades a CRLF file in place, keeping its line endings", async () => {
    const root = await tempDir();
    const earlier =
      '# mine\n[mcp_servers.variants]\ncommand = "npx"\nargs = ["-y", "@codual/variants@1.0.0", "mcp"]\n\n# docs\n[mcp_servers.docs]\ncommand = "docs-mcp"\n';
    await writeFiles(root, { ".codex/config.toml": earlier.replaceAll("\n", CRLF) });
    expect(await setUp(root, "codex")).toContain("Updated Codual Variants from 1.0.0 to 1.2.3");
    const text = await read(root, ".codex/config.toml");
    expect(text).not.toMatch(BARE_LF);
    expect(text).toContain(`${CRLF}${CRLF}# docs${CRLF}[mcp_servers.docs]`);
  });
});

describe("the open skill for Codex and Cursor", () => {
  const installed = projectOpenSkill(OPEN_SKILL, SPEC);

  it("is the plugin's skill, named for the project's skills folder, without the plugin's command", () => {
    expect(installed).toMatch(/^---\nname: variants-open\n/);
    expect(installed).not.toContain("/variants:open");
    expect(installed).toMatch(/^description: .*"open Codual Variants"/m);
    const bodyOf = (text: string) => text.slice(text.indexOf(FRONTMATTER_END) + FRONTMATTER_END.length);
    expect(bodyOf(installed).startsWith(MARKER)).toBe(true);
    expect(bodyOf(installed).slice(bodyOf(installed).indexOf("\n") + 1)).toBe(bodyOf(OPEN_SKILL));
  });

  it("replaces a copy an earlier setup wrote", async () => {
    const root = await tempDir();
    await writeFiles(root, { [SKILL_FILE]: projectOpenSkill(OPEN_SKILL, "@codual/variants@1.0.0") });
    expect(await setUp(root, "cursor")).toContain(`Updated ${SKILL_FILE}.`);
    expect(await read(root, SKILL_FILE)).toBe(installed);
  });

  it("leaves a copy a newer setup wrote as it is", async () => {
    const root = await tempDir();
    const newer = projectOpenSkill(OPEN_SKILL, "@codual/variants@2.0.0");
    await writeFiles(root, { [SKILL_FILE]: newer });
    const output = await setUp(root, "cursor");
    expect(output).toContain(
      `${SKILL_FILE} already has a newer version of Codual Variants (2.0.0), so setup left it as is.`,
    );
    expect(await read(root, SKILL_FILE)).toBe(newer);
  });

  it("refuses a copy without its marker, which holds the user's edits, writing nothing", async () => {
    const root = await tempDir();
    const edited = "my own version\n";
    await writeFiles(root, { [SKILL_FILE]: edited });
    await expect(setUp(root, "cursor")).rejects.toThrow(`You've edited ${SKILL_FILE}`);
    expect(await read(root, SKILL_FILE)).toBe(edited);
    await expectMissing(root, ".cursor/mcp.json");
  });
});
