import { spawn } from "node:child_process";
import { z } from "zod";
import type { AppTarget } from "./app-build.js";
import { TOOL_TIMEOUT_MS } from "./xcodebuild.js";

// None of a list's strings has a line break, so a `]` on its own line ends it.
const LIST_END = /\n\s*\]/;
const DEVICE_FOLDER = /\bDebug-iphoneos\b/g;
const COMPILE_ARGUMENTS = '"swiftASTCommandArguments"';
const BRIDGING_HEADER = "-import-objc-header";
// The compiler arguments a design needs too: where the app's modules and macros are, and how to read them.
const KEPT_WITH_VALUE: ReadonlySet<string> = new Set([
  ...["-sdk", "-target", "-swift-version", "-package-name", "-D", "-F", "-I", "-Xcc", BRIDGING_HEADER],
  ...["-enable-upcoming-feature", "-enable-experimental-feature", "-default-isolation"],
  ...["-plugin-path", "-external-plugin-path", "-load-plugin-executable"],
]);
// The same, written as one argument: `-DDEBUG`, `-I/path`.
const KEPT_WITH_VALUE_ATTACHED = /^-(?:[DFI].|cxx-interoperability-mode=)/;

/**
 * The arguments Xcode compiles the app's Swift with. Xcode prints them again for every file, each time with every
 * file's path, so reading stops at the app's first file.
 */
export async function compileArgumentsOf(
  { moduleName, simulatorSdk }: AppTarget,
  folder: string,
  buildArguments: readonly string[],
  signal: AbortSignal,
): Promise<string[]> {
  const showing = ["-showBuildSettingsForIndex", "-json", ...buildArguments];
  const printing = spawn("xcodebuild", showing, {
    cwd: folder,
    stdio: ["ignore", "pipe", "ignore"],
    signal,
    timeout: TOOL_TIMEOUT_MS,
  });
  // Stopped early on purpose, or by `signal`; either way the reading below says how it went.
  printing.on("error", () => undefined);
  try {
    for await (const compileArguments of argumentLists(printing.stdout.setEncoding("utf8"))) {
      if (compileArguments[compileArguments.indexOf("-module-name") + 1] === moduleName)
        return forSimulator(keptArguments(compileArguments), simulatorSdk);
    }
  } finally {
    printing.kill();
  }
  signal.throwIfAborted();
  throw new Error("Xcode didn't say how it compiles the app's Swift.");
}

/**
 * The arguments as they are for the simulator. For a project with no shared scheme, Xcode ignores the destination here
 * and says how it compiles for a real iPhone, which differs only in the SDK, the target and the build folders' names.
 */
export function forSimulator(compileArguments: readonly string[], simulatorSdk: string): string[] {
  return compileArguments.map((argument, index) => {
    const option = compileArguments[index - 1];
    if (option === "-sdk") return simulatorSdk;
    if (option === "-target") return argument.endsWith("-simulator") ? argument : `${argument}-simulator`;
    return argument.replaceAll(DEVICE_FOLDER, "Debug-iphonesimulator");
  });
}

/** Each list of compile arguments in the JSON Xcode prints, as it arrives. */
export async function* argumentLists(chunks: AsyncIterable<string>): AsyncGenerator<string[]> {
  let unread = "";
  for await (const chunk of chunks) {
    unread += chunk;
    for (let list = firstList(unread); list !== undefined; list = firstList(unread)) {
      unread = unread.slice(list.end);
      yield z.array(z.string()).parse(JSON.parse(list.json));
    }
    // Between lists there's nothing to keep but a key the chunk may have cut in two.
    if (!unread.includes(COMPILE_ARGUMENTS)) unread = unread.slice(-COMPILE_ARGUMENTS.length);
  }
}

/** The first whole list of compile arguments in `text`, and where it ends; undefined until all of it has arrived. */
function firstList(text: string): { json: string; end: number } | undefined {
  const key = text.indexOf(COMPILE_ARGUMENTS);
  if (key === -1) return undefined;
  const length = text.slice(key).search(LIST_END);
  if (length === -1) return undefined;
  const end = key + length;
  return { json: `${text.slice(text.indexOf("[", key), end)}]`, end };
}

/** The arguments a design is compiled with too: where to find modules and how to read them, not what to make. */
export function keptArguments(all: readonly string[]): string[] {
  const kept: string[] = [];
  for (let index = 0; index < all.length; index += 1) {
    const argument = all[index] ?? "";
    // Only speeds up reading one SDK, and it may not be the simulator's: `-Xcc -ivfsstatcache -Xcc <file>`.
    if (all[index + 1] === "-ivfsstatcache") index += 3;
    else if (KEPT_WITH_VALUE.has(argument)) {
      kept.push(argument, all[index + 1] ?? "");
      index += 1;
    } else if (KEPT_WITH_VALUE_ATTACHED.test(argument)) kept.push(argument);
  }
  return kept;
}

/** The arguments without the app's bridging header and its path. */
export const withoutBridgingHeader = (compileArguments: readonly string[]) =>
  compileArguments.filter(
    (argument, index) => argument !== BRIDGING_HEADER && compileArguments[index - 1] !== BRIDGING_HEADER,
  );
