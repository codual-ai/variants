import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline";
import { readIfThere } from "../missing-file.js";

const READY_TIMEOUT_MS = 120_000;
const STOP_GRACE_MS = 5_000;
const LOG_TAIL_CHARS = 2_000;
const DONE = /^done (\S+)$/;

export interface RenderServer {
  /**
   * Renders the variant in `folder` and resolves once the server has written its status. If the JVM dies
   * meanwhile it is started again once and the render retried; a second death rejects with its log's end.
   */
  render(renderId: string, folder: string, qualifiers: string, timeoutMs: number): Promise<void>;
  /** Stops the JVM this server started, and only it. */
  stop(): Promise<void>;
}

/** How to start the JVM: what the server module's `variantsServer` task wrote to `server.txt`. */
export interface ServerLaunch {
  java: string;
  args: string[];
  folder: string;
}

/** Reads `server.txt`: the JDK's home, the JVM options up to a blank line, then the classpath. */
export async function readLaunch(root: string, serverFolder: string): Promise<ServerLaunch> {
  const folder = path.join(root, serverFolder);
  const lines = (await readFile(path.join(folder, "server.txt"), "utf8")).split("\n");
  const blank = lines.indexOf("");
  const [javaHome = "", ...options] = lines.slice(0, blank);
  const classpath = lines.slice(blank + 1).filter((line) => line !== "");
  const args = [
    ...options,
    "-Xmx2g",
    "-Droborazzi.test.record=true",
    // Robolectric downloads its Android jar here rather than into ~/.m2.
    `-Dmaven.repo.local=${path.join(root, "m2")}`,
    "-cp",
    classpath.join(path.delimiter),
    "RenderServer",
  ];
  return { java: path.join(javaHome, "bin", "java"), args, folder };
}

interface Running {
  child: ChildProcessWithoutNullStreams;
  /** Settles each render waiting on a `done` line, by render id. */
  waiting: Map<string, () => void>;
  exited: Promise<void>;
}

/** The render JVM, started on the first render and kept for the session. */
export function createRenderServer(launch: ServerLaunch): RenderServer {
  let running: Promise<Running> | undefined;
  let stopped = false;

  const ensure = () => {
    if (stopped) return Promise.reject(new Error("The renderer was stopped."));
    running ??= start(launch).catch((error: unknown) => {
      running = undefined;
      throw error;
    });
    return running;
  };

  const attempt = async (line: string, renderId: string, timeoutMs: number) => {
    const server = await ensure();
    return new Promise<"done" | "died">((resolve, reject) => {
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        server.waiting.delete(renderId);
        // A render stuck past its time leaves the JVM unusable. It is stopped before the render fails, so it
        // can't write into a folder the next job reuses; the next render starts a fresh one.
        running = undefined;
        void stopRunning(server).then(() =>
          reject(new Error(`It didn't render within ${timeoutMs / 1000} s.`)),
        );
      }, timeoutMs);
      server.waiting.set(renderId, () => {
        clearTimeout(timer);
        resolve("done");
      });
      void server.exited.then(() => {
        clearTimeout(timer);
        if (!timedOut) resolve("died");
      });
      server.child.stdin.write(line);
    });
  };

  return {
    async render(renderId, folder, qualifiers, timeoutMs) {
      const line = `${renderId}\t${folder}\t${qualifiers}\n`;
      if ((await attempt(line, renderId, timeoutMs)) === "done") return;
      running = undefined;
      // Being stopped ends the JVM too; that isn't a death to recover from.
      if (stopped) throw new Error("The renderer was stopped.");
      if ((await attempt(line, renderId, timeoutMs)) === "done") return;
      running = undefined;
      throw new Error(`The render JVM stopped twice. ${await logTail(launch.folder)}`.trim());
    },
    async stop() {
      stopped = true;
      const stopping = running;
      running = undefined;
      const server = await stopping?.catch(() => undefined);
      if (server !== undefined) await stopRunning(server);
    },
  };
}

async function start(launch: ServerLaunch): Promise<Running> {
  const child = spawn(launch.java, launch.args, { cwd: launch.folder, stdio: ["pipe", "pipe", "pipe"] });
  const waiting = new Map<string, () => void>();
  const exited = new Promise<void>((resolve) => child.once("close", () => resolve()));
  // What the JVM prints before it sends its output to server.log, such as a bad option, explains a failed start.
  let early = "";
  child.stderr.on("data", (chunk: Buffer) => {
    early = (early + chunk.toString()).slice(-LOG_TAIL_CHARS);
  });
  // A write to a JVM that just died fails here; its death is reported through `exited` instead.
  child.stdin.on("error", () => {});
  const lines = createInterface({ input: child.stdout });
  const ready = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("The render JVM didn't start in time.")),
      READY_TIMEOUT_MS,
    );
    lines.on("line", (line) => {
      if (line === "ready") {
        clearTimeout(timer);
        resolve();
      }
      const renderId = DONE.exec(line)?.[1] ?? "";
      waiting.get(renderId)?.();
      waiting.delete(renderId);
    });
    child.once("error", (error) => {
      clearTimeout(timer);
      reject(new Error(`Couldn't start the render JVM (${launch.java}): ${error.message}`));
    });
    void exited.then(async () => {
      clearTimeout(timer);
      const why = early.trim() || (await logTail(launch.folder));
      reject(new Error(`The render JVM exited while starting. ${why}`.trim()));
    });
  });
  const server = { child, waiting, exited };
  try {
    await ready;
  } catch (error) {
    await stopRunning(server);
    throw error;
  }
  return server;
}

/** Closes the JVM's stdin, which ends it; kills it if it doesn't end in time. */
async function stopRunning({ child, exited }: Running) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  child.stdin.end();
  const timer = setTimeout(() => child.kill("SIGKILL"), STOP_GRACE_MS);
  await exited;
  clearTimeout(timer);
}

async function logTail(folder: string): Promise<string> {
  const log = await readIfThere(path.join(folder, "server.log"));
  return log.trim().slice(-LOG_TAIL_CHARS);
}
