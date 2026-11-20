import { type ChildProcess, spawn } from "node:child_process";
import { open } from "node:fs/promises";
import { createServer } from "node:net";
import path from "node:path";
import type { Teardown } from "../teardown.js";

const READY_TIMEOUT_MS = 120_000;
const READY_POLL_MS = 100;
const STOP_TIMEOUT_MS = 10_000;
const RUNNING = "packager-status:running";

export interface Metro {
  readonly port: number;
  stop(): Promise<void>;
}

/**
 * Starts Metro for the harness in its own process group and waits until its status endpoint answers. Its
 * stop is recorded as soon as it is spawned, so a stop during the wait still ends it.
 */
export async function startMetro(root: string, teardown: Teardown): Promise<Metro> {
  const port = await freePort();
  const log = await open(path.join(root, "metro.log"), "w");
  const metro = spawn(
    process.execPath,
    [path.join(root, "node_modules", "expo", "bin", "cli"), "start", "--port", String(port)],
    {
      cwd: root,
      detached: true,
      stdio: ["ignore", log.fd, log.fd],
      env: metroEnvironment(),
    },
  );
  await log.close();
  const stop = () => stopProcess(metro);
  await teardown.add(stop);
  await waitUntilRunning(metro, port);
  return { port, stop };
}

function metroEnvironment(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, EXPO_NO_TELEMETRY: "1", EXPO_OFFLINE: "1" };
  // In CI mode Expo turns off file watching, which Fast Refresh needs.
  delete env.CI;
  return env;
}

async function waitUntilRunning(metro: ChildProcess, port: number) {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (metro.exitCode !== null)
      throw new Error(`Metro exited with code ${metro.exitCode}; see metro.log in the harness.`);
    try {
      const status = await fetch(`http://127.0.0.1:${port}/status`).then((response) => response.text());
      if (status === RUNNING) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, READY_POLL_MS));
  }
  throw new Error(`Metro didn't start within ${READY_TIMEOUT_MS / 1000} s; see metro.log in the harness.`);
}

/** Stops only the process group this module started. */
async function stopProcess(child: ChildProcess) {
  if (child.pid === undefined || child.exitCode !== null) return;
  const exited = new Promise<void>((resolve) => child.once("exit", () => resolve()));
  process.kill(-child.pid, "SIGTERM");
  const timer = setTimeout(
    () => child.pid !== undefined && process.kill(-child.pid, "SIGKILL"),
    STOP_TIMEOUT_MS,
  );
  await exited;
  clearTimeout(timer);
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = address !== null && typeof address !== "string" ? address.port : 0;
      server.close(() =>
        port === 0 ? reject(new Error("Couldn't find a free port for Metro.")) : resolve(port),
      );
    });
  });
}
