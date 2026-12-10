import path from "node:path";
import {
  importedNames,
  isAliasPrefix,
  isRelativePath,
  localTarget,
  resolveFile,
} from "@codual/variants-render";
import { type FileChanges, git } from "@codual/variants-runner";
import type ts from "typescript";
import { z } from "zod";
import { fileAt } from "./repo.js";

const BABEL_CONFIGS = [
  "babel.config.js",
  "babel.config.cjs",
  "babel.config.mjs",
  ".babelrc",
  ".babelrc.json",
];
const CODE = /\.(?:[cm]?[jt]s|[jt]sx)$/;
const MAX_JOB_FILES = 1_999; // The generated React Native entry takes one more slot.

const tsPaths = z.object({
  compilerOptions: z.object({
    baseUrl: z.string().optional(),
    paths: z.record(z.string(), z.array(z.string())).optional(),
  }),
});

/** Records only the folder prefixes the renderer can express, inside the supplied project's root. */
function putAlias(aliases: Map<string, string>, key: string, target: string, base = "."): void {
  if (key.includes("*") || target.includes("*") || path.posix.isAbsolute(target) || /^[\w]+:/.test(target))
    return;
  if (path.posix.isAbsolute(base) || /^[\w]+:/.test(base) || target.includes("\\") || base.includes("\\"))
    return;
  const prefix = key.endsWith("/") ? key : `${key}/`;
  const folder = path.posix.join(base, target).replace(/\/$/, "");
  if (isAliasPrefix(prefix) && (folder === "." || isRelativePath(folder))) {
    aliases.set(prefix, folder === "." ? "" : `${folder}/`);
  }
}

function readTypeScriptAliases(compiler: typeof ts, aliases: Map<string, string>, text: string): void {
  const { config, error } = compiler.parseConfigFileTextToJson("tsconfig.json", text);
  if (error !== undefined) return;
  const parsed = tsPaths.safeParse(config);
  if (!parsed.success) return;
  const { paths = {}, baseUrl } = parsed.data.compilerOptions;
  for (const [pattern, [target]] of Object.entries(paths)) {
    if (pattern.endsWith("/*") && target?.endsWith("/*")) {
      putAlias(aliases, pattern.slice(0, -1), target.slice(0, -1), baseUrl);
    }
  }
}

/** Reads the static module-resolver configuration without loading the app's Babel code. */
function readBabelAliases(
  compiler: typeof ts,
  aliases: Map<string, string>,
  file: string,
  text: string,
): void {
  const nameOf = (name: ts.PropertyName) =>
    compiler.isIdentifier(name) || compiler.isStringLiteral(name) ? name.text : undefined;
  const source = compiler.createSourceFile(
    file,
    file.startsWith(".") ? `(${text})` : text,
    compiler.ScriptTarget.Latest,
    false,
    compiler.ScriptKind.JS,
  );
  const visit = (node: ts.Node): void => {
    if (compiler.isArrayLiteralExpression(node)) {
      const [plugin, options] = node.elements;
      if (
        plugin !== undefined &&
        compiler.isStringLiteral(plugin) &&
        plugin.text === "module-resolver" &&
        options !== undefined &&
        compiler.isObjectLiteralExpression(options)
      ) {
        for (const prop of options.properties) {
          if (
            !compiler.isPropertyAssignment(prop) ||
            nameOf(prop.name) !== "alias" ||
            !compiler.isObjectLiteralExpression(prop.initializer)
          )
            continue;
          for (const alias of prop.initializer.properties) {
            if (!compiler.isPropertyAssignment(alias) || !compiler.isStringLiteralLike(alias.initializer))
              continue;
            const key = nameOf(alias.name);
            const target = alias.initializer.text;
            if (key !== undefined && (target === "." || target.startsWith("./"))) {
              putAlias(aliases, key, target);
            }
          }
        }
      }
    }
    compiler.forEachChild(node, visit);
  };
  visit(source);
}

/** Adds files reached through the app's supported alias prefixes and returns those mappings for Metro. */
export async function rnAliasFiles({
  repo,
  commit,
  files,
  drafted,
}: {
  repo: string;
  commit: string;
  files: Record<string, string>;
  drafted: FileChanges;
}): Promise<Record<string, string>> {
  const read = async (file: string) =>
    drafted.has(file) ? (drafted.get(file) ?? undefined) : fileAt(repo, commit, file);
  const configPaths = ["tsconfig.json", ...BABEL_CONFIGS];
  const configTree = await git(repo, ["ls-tree", "--name-only", "-z", commit, "--", ...configPaths]);
  const present = new Set(configTree.split("\0"));
  const hasConfig = (file: string) => (drafted.has(file) ? drafted.get(file) !== null : present.has(file));
  const babelFile = BABEL_CONFIGS.find(hasConfig);
  if (!hasConfig("tsconfig.json") && babelFile === undefined) return {};

  const { default: compiler } = await import("typescript");
  const aliases = new Map<string, string>();
  if (hasConfig("tsconfig.json")) {
    const text = await read("tsconfig.json");
    if (text !== undefined) readTypeScriptAliases(compiler, aliases, text);
  }
  if (babelFile !== undefined) {
    const text = await read(babelFile);
    if (text !== undefined) readBabelAliases(compiler, aliases, babelFile, text);
  }
  const routes = Object.fromEntries(aliases);
  if (aliases.size === 0) return routes;

  const listed = await git(repo, ["ls-tree", "-r", "--name-only", "-z", commit]);
  const paths = new Set(listed.split("\0").filter(isRelativePath));
  for (const [file, value] of drafted) {
    if (value === null) paths.delete(file);
    else if (isRelativePath(file)) paths.add(file);
  }

  const sources = Object.keys(files);
  const original = new Set(sources);
  const visited = new Set(sources);
  const prefixes = [...aliases.keys()];
  for (const file of sources) {
    if (!CODE.test(file)) continue;
    for (const specifier of importedNames(files[file] ?? "").keys()) {
      if (original.has(file) && !prefixes.some((prefix) => specifier.startsWith(prefix))) continue;
      const target = localTarget(file, specifier, routes);
      if (target === undefined || !isRelativePath(target)) continue;
      const resolved = resolveFile(target, paths);
      if (
        resolved === undefined ||
        visited.has(resolved) ||
        sources.length >= MAX_JOB_FILES ||
        !CODE.test(resolved)
      )
        continue;
      visited.add(resolved);
      const text = await read(resolved);
      if (text === undefined) continue;
      files[resolved] = text;
      sources.push(resolved);
    }
  }
  return routes;
}
