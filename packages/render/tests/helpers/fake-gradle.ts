import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { tempDir } from "./temp.js";

// Reads a variant's screen sources, which hold the markers the fakes act on.
const SCREEN_TEXT = `
const screenText = (folder) => {
  const screen = path.join(folder, "src", "main", "kotlin", "screen");
  if (!fs.existsSync(screen)) return { files: [], text: "" };
  const files = fs.readdirSync(screen, { recursive: true }).filter((f) => f.endsWith(".kt"));
  return { screen, files, text: files.map((f) => fs.readFileSync(path.join(screen, f), "utf8")).join("\\n") };
};
`;

/**
 * A stand-in for Gradle that logs each call. `:variantN:varianceClasses` writes the variant's classes list,
 * or prints a Kotlin error if its screen says `FAILS_TO_COMPILE`; `:server:varianceServer` points the
 * server at the fake JVM.
 */
const GRADLE = `#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
${SCREEN_TEXT}
const args = process.argv.slice(2);
fs.appendFileSync(process.env.FAKE_GRADLE_LOG, JSON.stringify({ args, home: process.env.GRADLE_USER_HOME }) + "\\n");
if (args.includes("--stop")) process.exit(0);
const root = args[args.indexOf("--project-dir") + 1];
let failed = false;
for (const task of args.filter((arg) => arg.startsWith(":"))) {
  const [, module, name] = task.split(":");
  const folder = path.join(root, module);
  if (name === "varianceServer") {
    fs.writeFileSync(path.join(folder, "server.txt"), process.env.FAKE_JAVA_HOME + "\\n-Dfake=1\\n\\n/fake/classpath\\n");
    continue;
  }
  const { screen, files, text } = screenText(folder);
  if (text.includes("HANGS_COMPILING")) setInterval(() => {}, 1000);
  else if (text.includes("FAILS_TO_COMPILE")) {
    const file = files.find((f) => fs.readFileSync(path.join(screen, f), "utf8").includes("FAILS_TO_COMPILE"));
    console.error("e: file://" + path.join(screen, file) + ":3:5 Unresolved reference 'FAILS_TO_COMPILE'.");
    failed = true;
  } else fs.writeFileSync(path.join(folder, "classes.txt"), path.join(folder, "build", "classes") + "\\n");
}
process.exitCode = failed ? 1 : 0;
`;

/**
 * A stand-in for the render JVM, speaking the server's protocol. Per render it acts on the variant's
 * screen: `THROWS` reports a failed render, `STALE` reports an old render id, `HANGS` never answers,
 * `DIES` ends the JVM every time and `DIES_ONCE` only the first time; anything else renders a PNG.
 */
const JAVA = `#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const readline = require("node:readline");
${SCREEN_TEXT}
fs.appendFileSync(process.env.FAKE_JAVA_LOG, "start\\n");
console.log("ready");
readline.createInterface({ input: process.stdin }).on("line", (line) => {
  const [id, folder, qualifiers] = line.split("\\t");
  fs.appendFileSync(process.env.FAKE_JAVA_LOG, "render " + id + " " + qualifiers + "\\n");
  const { text } = screenText(folder);
  const status = path.join(folder, "status.txt");
  const once = path.join(path.dirname(process.env.FAKE_JAVA_LOG), "died-once");
  if (text.includes("HANGS")) return;
  if (text.includes("DIES_ONCE") && !fs.existsSync(once)) {
    fs.writeFileSync(once, "");
    process.exit(1);
  }
  if (text.includes("DIES") && !text.includes("DIES_ONCE")) {
    fs.writeFileSync("server.log", "java.lang.OutOfMemoryError: boom");
    process.exit(1);
  }
  if (text.includes("THROWS")) fs.writeFileSync(status, id + "\\nfailed\\njava.lang.IllegalStateException: boom\\n");
  else {
    fs.writeFileSync(path.join(folder, "render.png"), Buffer.from(id));
    fs.writeFileSync(status, (text.includes("STALE") ? "old-id" : id) + "\\nrendered\\n");
  }
  console.log("done " + id);
});
process.stdin.on("end", () => process.exit(0));
`;

export interface FakeGradleCall {
  args: string[];
  home: string | undefined;
}

async function script(file: string, text: string) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, text);
  await chmod(file, 0o755);
}

const readLog = (file: string) => readFile(file, "utf8").catch(() => "");

/**
 * Writes the fake Gradle at `file` (or in a new temporary folder) and the fake JVM it points the server at.
 * Their logs live outside the harness, so they outlive a clean that removes it.
 */
export async function fakeGradle(file?: string) {
  const executable = file ?? path.join(await tempDir(), "gradle");
  await script(executable, GRADLE);
  const javaHome = await tempDir();
  await script(path.join(javaHome, "bin", "java"), JAVA);
  const logs = await tempDir();
  process.env.FAKE_GRADLE_LOG = path.join(logs, "gradle.log");
  process.env.FAKE_JAVA_LOG = path.join(logs, "java.log");
  process.env.FAKE_JAVA_HOME = javaHome;
  return {
    executable,
    async calls(): Promise<FakeGradleCall[]> {
      const log = await readLog(path.join(logs, "gradle.log"));
      return log
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line));
    },
    /** What the fake JVM did: `start` per launch and `render <id> <qualifiers>` per request. */
    async jvm(): Promise<string[]> {
      return (await readLog(path.join(logs, "java.log"))).split("\n").filter(Boolean);
    },
  };
}

/** An Android SDK folder with just the platform the harness compiles against, set as ANDROID_HOME. */
export async function fakeAndroidSdk(): Promise<string> {
  const sdk = await tempDir({ "platforms/android-36/android.jar": "" });
  process.env.ANDROID_HOME = sdk;
  return sdk;
}
