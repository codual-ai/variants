import { chmod, mkdir, readFile, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { type ServerChange, withCodexServer, withCursorServer } from "./mcp-config.js";
import { isNewer, newerAlready, versionOf } from "./versions.js";

export const SETUP_TOOLS = ["codex", "cursor"] as const;
export type SetupTool = (typeof SETUP_TOOLS)[number];

export interface SetupOptions {
  /** The project's git root, where the files go. */
  readonly root: string;
  readonly tool: SetupTool;
  /** Print what would be written instead of writing it. */
  readonly dryRun: boolean;
  /** The text of the plugin's skills/open/SKILL.md. */
  readonly openSkill: string;
  /** What the chat server runs: `@codual/variants@<version>`, or a local build's folder. */
  readonly spec: string;
}

interface FileChange {
  readonly file: string;
  readonly status: "create" | "update" | "unchanged";
  readonly text: string;
  /** What to say once it's applied. */
  readonly done: string;
}

const SKILL_NAME = "variants-open";
// Both tools read project skills from here.
const SKILL_FILE = `.agents/skills/${SKILL_NAME}/SKILL.md`;
const FRONTMATTER = /^---\n([\s\S]*?)\n---\n/;
const NAME_LINE = /^name: .*$/m;
const PERMISSIONS = 0o777;
const MARKER_START = "<!-- Written by `variants setup` ";
const MARKER_END = ", which replaces this file when run again. Remove this line to keep your edits. -->";
const MARKER = /^<!-- Written by `variants setup` (.+?), which replaces this file when run again\./m;

const TOOLS = {
  codex: {
    file: ".codex/config.toml",
    merge: withCodexServer,
    next: `Codex only reads .codex/config.toml in trusted projects. Then say "open Codual Variants", or use $${SKILL_NAME}.`,
  },
  cursor: {
    file: ".cursor/mcp.json",
    merge: withCursorServer,
    next: `Turn on the variants server in Cursor's MCP settings if it's off. Then say "open Codual Variants", or use /${SKILL_NAME}.`,
  },
} as const satisfies Record<SetupTool, unknown>;

/**
 * Registers the chat server and installs the open skill for one tool in a project, keeping the user's other
 * config and upgrading what it wrote before. Returns what it did, or with `dryRun`, what it would write. Throws,
 * writing nothing, on a config it can't read, or a server or skill of that name it didn't write.
 */
export async function runSetup(options: SetupOptions): Promise<string> {
  const changes = await planSetup(options);
  if (options.dryRun) return changes.map(preview).join("\n");
  await applySetup(options.root, changes);
  return [...changes.map((change) => change.done), TOOLS[options.tool].next].join("\n");
}

/** The plugin's open skill, named for a project's skills folder and marked as setup's at `spec`'s version. */
export function projectOpenSkill(source: string, spec: string): string {
  const frontmatter = FRONTMATTER.exec(source)?.[1];
  if (frontmatter === undefined || !NAME_LINE.test(frontmatter))
    throw new Error("The open skill's frontmatter has no name.");
  const renamed = frontmatter.replace(NAME_LINE, `name: ${SKILL_NAME}`);
  const marker = `${MARKER_START}${versionOf(spec)}${MARKER_END}`;
  return source.replace(`${frontmatter}\n---\n`, `${renamed}\n---\n${marker}\n`);
}

async function planSetup({ root, tool, openSkill, spec }: SetupOptions): Promise<FileChange[]> {
  const { file, merge } = TOOLS[tool];
  const [config, skill] = await Promise.all([readIfPresent(root, file), readIfPresent(root, SKILL_FILE)]);
  return [
    configChange(file, config, merge(file, config ?? "", spec), spec),
    skillChange(skill, projectOpenSkill(openSkill, spec), spec),
  ];
}

function skillChange(current: string | undefined, text: string, spec: string): FileChange {
  if (current === undefined) return fileChange(SKILL_FILE, current, text);
  const written = MARKER.exec(current)?.[1];
  if (written === undefined)
    throw new Error(`You've edited ${SKILL_FILE}, so setup left it alone. Delete it to get a fresh copy.`);
  if (!isNewer(written, spec)) return fileChange(SKILL_FILE, current, text);
  return {
    file: SKILL_FILE,
    status: "unchanged",
    text: current,
    done: newerAlready(SKILL_FILE, written),
  };
}

function configChange(
  file: string,
  current: string | undefined,
  change: ServerChange,
  spec: string,
): FileChange {
  if (change.state === "same") return fileChange(file, current, current ?? "");
  if (change.state === "newer")
    return { file, status: "unchanged", text: current ?? "", done: newerAlready(file, change.spec) };
  const written = fileChange(file, current, change.text);
  if (change.upgradedFrom === undefined) return written;
  return {
    ...written,
    done: `Updated Codual Variants from ${versionOf(change.upgradedFrom)} to ${versionOf(spec)} in ${file}.`,
  };
}

function fileChange(file: string, current: string | undefined, text: string): FileChange {
  if (current === undefined) return { file, status: "create", text, done: `Created ${file}.` };
  if (current === text) return { file, status: "unchanged", text, done: `${file} is already set up.` };
  return { file, status: "update", text, done: `Updated ${file}.` };
}

const preview = ({ file, status, text, done }: FileChange) =>
  status === "unchanged" ? done : `Would ${status} ${file}:\n${text}`;

async function applySetup(root: string, changes: readonly FileChange[]) {
  for (const { file, status, text } of changes) {
    if (status === "unchanged") continue;
    const target = path.join(root, file);
    await mkdir(path.dirname(target), { recursive: true });
    await replaceAtomically(target, text);
  }
}

/**
 * Writes `text` beside the file and renames it over it, so an interrupted setup never leaves the file half written.
 * Keeps the file's mode, and writes through a symlink to the file it points at.
 */
async function replaceAtomically(target: string, text: string) {
  const file = await realpath(target).catch(unlessMissing(target));
  const mode = await stat(file).then((stats) => stats.mode & PERMISSIONS, unlessMissing(undefined));
  const temporary = `${file}.${process.pid}.tmp`;
  try {
    await writeFile(temporary, text);
    if (mode !== undefined) await chmod(temporary, mode);
    await rename(temporary, file);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

/** Handles a missing file by settling with `fallback`, and rethrows any other error. */
const unlessMissing =
  <Fallback>(fallback: Fallback) =>
  (error: unknown): Fallback => {
    if (isMissing(error)) return fallback;
    throw error;
  };

const isMissing = (error: unknown) => error instanceof Error && "code" in error && error.code === "ENOENT";

/** The file's text, or undefined when there's no such file. */
async function readIfPresent(root: string, file: string): Promise<string | undefined> {
  try {
    return await readFile(path.join(root, file), "utf8");
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw error;
  }
}
