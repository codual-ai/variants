import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ensureExpoGo } from "../src/rn/expo-go.js";
import { tempDir } from "./helpers/temp.js";

const servers: Server[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    server.close();
  }
});

/** Serves a small app archive and returns its URL and checksum. */
async function serveArchive(): Promise<{ url: string; sha256: string }> {
  const source = await tempDir({ "Info.plist": "plist" });
  const archive = path.join(await tempDir(), "app.tar.gz");
  execFileSync("tar", ["-czf", archive, "-C", source, "."]);
  const bytes = readFileSync(archive);
  const server = createServer((_request, response) => response.end(bytes));
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = address !== null && typeof address !== "string" ? address.port : 0;
  return {
    url: `http://127.0.0.1:${port}/app.tar.gz`,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
}

describe("ensureExpoGo", () => {
  it("unpacks the app once its checksum matches", async () => {
    const cacheDir = await tempDir();
    const archive = await serveArchive();
    const app = await ensureExpoGo(cacheDir, { version: "1.0.0", ...archive });
    expect(await readFile(path.join(app, "Info.plist"), "utf8")).toBe("plist");
  });

  it("refuses an archive whose checksum doesn't match and leaves nothing to install", async () => {
    const cacheDir = await tempDir();
    const archive = await serveArchive();
    const source = { version: "1.0.0", url: archive.url, sha256: "0".repeat(64) };
    await expect(ensureExpoGo(cacheDir, source)).rejects.toThrow(/doesn't match its checksum/);
    for (const leftover of ["Expo Go.app", "download"]) {
      await expect(stat(path.join(cacheDir, "expo-go", "1.0.0", leftover))).rejects.toThrow(/ENOENT/);
    }
  });

  it("stops a download that hasn't finished once it's aborted, and leaves nothing to install", async () => {
    const cacheDir = await tempDir();
    const server = createServer((_request, response) => response.write("partial"));
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    const port = address !== null && typeof address !== "string" ? address.port : 0;
    const quit = new AbortController();
    const source = { version: "1.0.0", url: `http://127.0.0.1:${port}/app.tar.gz`, sha256: "0".repeat(64) };
    const installing = ensureExpoGo(cacheDir, source, quit.signal);
    setTimeout(() => quit.abort(), 100);
    await expect(installing).rejects.toThrow();
    for (const leftover of ["Expo Go.app", "download"]) {
      await expect(stat(path.join(cacheDir, "expo-go", "1.0.0", leftover))).rejects.toThrow(/ENOENT/);
    }
  });
});
