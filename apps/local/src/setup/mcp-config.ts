import { isDeepStrictEqual } from "node:util";
import { parse as parseToml, stringify as stringifyToml } from "smol-toml";
import { z } from "zod";

export const PACKAGE = "@codual/variance";

/** What setting the server up does: nothing, nothing since a newer Variance is set up, or a write. */
export type ServerChange =
  | { readonly state: "same" }
  | { readonly state: "newer"; readonly spec: string }
  | { readonly state: "written"; readonly text: string; readonly upgradedFrom: string | undefined };

const SERVER_NAME = "variance";
const PACKAGE_PREFIX = `${PACKAGE}@`;
const PACKAGE_SPEC = new RegExp(`^${PACKAGE_PREFIX}\\S+$`);
const RELEASE = /^(\d+)\.(\d+)\.(\d+)$/;
// VARIANCE_CLI names a local build's apps/local folder.
const LOCAL_BUILD = /[/\\]apps[/\\]local[/\\]?$/;
const SERVER_TABLE = new RegExp(`^\\[mcp_servers\\.${SERVER_NAME}\\][ \\t]*\\n`, "m");
const NEXT_TABLE = /^[ \t]*\[/m;
const NOTE_LINE = /^[ \t]*(#.*)?$/;
const INDENT = /^([ \t]+)\S/m;
// Codex waits 10 s by default; the first start downloads the package.
const CODEX_STARTUP_SECONDS = 60;
const serversSchema = z.record(z.string(), z.unknown());
const codexSchema = z.looseObject({ mcp_servers: serversSchema.optional() });
const cursorSchema = z.looseObject({ mcpServers: serversSchema.optional() });
const ourEntrySchema = z.strictObject({
  type: z.literal("stdio").optional(),
  command: z.literal("npx"),
  args: z.tuple([z.literal("-y"), z.string(), z.literal("mcp")]),
  startup_timeout_sec: z.number().optional(),
});

type Existing =
  | { readonly state: "absent" }
  | { readonly state: "same" }
  | { readonly state: "ours"; readonly spec: string }
  | { readonly state: "newer"; readonly spec: string };
type CodexConfig = z.infer<typeof codexSchema>;

/** The version a package spec names, or the local build's folder. */
export const versionOf = (spec: string) => spec.replace(PACKAGE_PREFIX, "");

/** How the agent starts `variance mcp` from `spec`: a package at a version, or a local build. */
const serverArgs = (spec: string) => ["-y", spec, "mcp"];

/**
 * Sets the chat server in the Codex config, editing the user's text in place so their other entries, comments and
 * layout stay as they are.
 */
export function withCodexServer(file: string, current: string, spec: string): ServerChange {
  const entry = { command: "npx", args: serverArgs(spec), startup_timeout_sec: CODEX_STARTUP_SECONDS };
  const before = readToml(file, current);
  const found = existingServer(file, before.mcp_servers, entry, spec);
  if (found.state === "same" || found.state === "newer") return found;
  const table = stringifyToml({ mcp_servers: { [SERVER_NAME]: entry } });
  const text = found.state === "absent" ? appended(current, table) : replacedTable(current, table);
  if (text === undefined || !changesOnlyServer(before, text, entry))
    throw new Error(`Couldn't set the ${SERVER_NAME} server in ${file} as it's laid out; set it by hand.`);
  return written(text, found, spec);
}

/** Sets the chat server in the Cursor config, keeping its other entries and its indentation. */
export function withCursorServer(file: string, current: string, spec: string): ServerChange {
  const entry = { type: "stdio", command: "npx", args: serverArgs(spec) };
  const config = readJson(file, current);
  const found = existingServer(file, config.mcpServers, entry, spec);
  if (found.state === "same" || found.state === "newer") return found;
  const merged = { ...config, mcpServers: { ...config.mcpServers, [SERVER_NAME]: entry } };
  return written(`${JSON.stringify(merged, null, INDENT.exec(current)?.[1] ?? 2)}\n`, found, spec);
}

const written = (text: string, found: Existing, spec: string): ServerChange => ({
  state: "written",
  text,
  upgradedFrom: found.state === "ours" && found.spec !== spec ? found.spec : undefined,
});

function existingServer(
  file: string,
  servers: Readonly<Record<string, unknown>> | undefined,
  entry: unknown,
  spec: string,
): Existing {
  const found = servers?.[SERVER_NAME];
  if (found === undefined) return { state: "absent" };
  if (isDeepStrictEqual(plain(found), entry)) return { state: "same" };
  const existing = ourEntrySchema.safeParse(found).data?.args[1];
  if (existing === undefined || !(PACKAGE_SPEC.test(existing) || LOCAL_BUILD.test(existing)))
    throw new Error(
      `${file} already has a "${SERVER_NAME}" MCP server setup didn't write; remove it, then run setup again.`,
    );
  return isNewer(existing, spec) ? { state: "newer", spec: existing } : { state: "ours", spec: existing };
}

/** Whether both specs name releases and `spec` names a later one than `than`. */
function isNewer(spec: string, than: string): boolean {
  const [version, other] = [RELEASE.exec(versionOf(spec)), RELEASE.exec(versionOf(than))];
  if (version === null || other === null) return false;
  for (let part = 1; part <= 3; part += 1) {
    const difference = Number(version[part]) - Number(other[part]);
    if (difference !== 0) return difference > 0;
  }
  return false;
}

function appended(current: string, table: string): string {
  const separator = current === "" ? "" : current.endsWith("\n") ? "\n" : "\n\n";
  return `${current}${separator}${table}`;
}

/**
 * The text with the server's own keys replaced, keeping the comments and blank lines that end its table, or
 * undefined when it isn't written as a table.
 */
function replacedTable(current: string, table: string): string | undefined {
  const header = SERVER_TABLE.exec(current);
  if (header === null) return undefined;
  const rest = current.slice(header.index + header[0].length);
  const next = rest.search(NEXT_TABLE);
  const lines = (next === -1 ? rest : rest.slice(0, next)).split("\n");
  let notesStart = lines.length;
  while (notesStart > 0 && NOTE_LINE.test(lines[notesStart - 1] ?? "")) notesStart -= 1;
  const notes = lines.slice(notesStart).join("\n");
  return `${current.slice(0, header.index)}${table}${notes}${next === -1 ? "" : rest.slice(next)}`;
}

/** Whether the edited text parses to the same config with only the server set to `entry`. */
function changesOnlyServer(before: CodexConfig, text: string, entry: unknown): boolean {
  try {
    const after = codexSchema.parse(parseToml(text));
    return (
      isDeepStrictEqual(plain(after.mcp_servers?.[SERVER_NAME]), entry) &&
      isDeepStrictEqual(plain(withoutServer(after)), plain(withoutServer(before)))
    );
  } catch {
    return false;
  }
}

function withoutServer({ mcp_servers, ...config }: CodexConfig): unknown {
  const { [SERVER_NAME]: _server, ...others } = mcp_servers ?? {};
  return { ...config, mcp_servers: others };
}

// TOML tables parse as objects without a prototype; compare them as plain data.
const plain = (value: unknown): unknown =>
  value === undefined ? undefined : JSON.parse(JSON.stringify(value));

function readToml(file: string, text: string) {
  let parsed: unknown;
  try {
    parsed = parseToml(text);
  } catch {
    throw unreadable(file, "TOML");
  }
  return parseConfig(file, codexSchema, parsed);
}

function readJson(file: string, text: string) {
  if (text.trim() === "") return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw unreadable(file, "JSON");
  }
  return parseConfig(file, cursorSchema, parsed);
}

function parseConfig<Config>(file: string, schema: z.ZodType<Config>, parsed: unknown): Config {
  const config = schema.safeParse(parsed);
  if (!config.success)
    throw new Error(`${file} isn't laid out as an MCP config; fix it, then run setup again.`);
  return config.data;
}

const unreadable = (file: string, format: string) =>
  new Error(`Couldn't read ${file} as ${format}; fix it, then run setup again.`);
