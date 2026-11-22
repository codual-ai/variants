import { execFileSync } from "node:child_process";
import { chmod, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { tempDir } from "../../../packages/runner/tests/helpers/repo.js";
import { readSessionFile, removeSessionFile, writeSessionFile } from "../src/session-file.js";

const SESSION = { port: 4321, token: "a-token" };
const isPosix = process.platform !== "win32";

const fileIn = async () => path.join(await tempDir(), "repo-id", "session.json");

describe("the session file", () => {
  it("is written readable by this user only, and read back", async () => {
    const file = await fileIn();
    await writeSessionFile(file, SESSION);
    if (isPosix) expect((await stat(file)).mode & 0o777).toBe(0o600);
    expect(await readSessionFile(file)).toEqual({ found: true, session: SESSION });
  });

  it("replaces a file a stopped workspace left, without keeping its mode", async () => {
    const file = await fileIn();
    await writeSessionFile(file, { port: 1, token: "old" });
    await chmod(file, 0o644);
    await writeSessionFile(file, SESSION);
    if (isPosix) expect((await stat(file)).mode & 0o777).toBe(0o600);
    expect(await readSessionFile(file)).toEqual({ found: true, session: SESSION });
  });

  it("says there is none when no workspace wrote one", async () => {
    expect(await readSessionFile(await fileIn())).toEqual({ found: false, reason: "missing" });
  });

  it.runIf(isPosix)("refuses a file others can read", async () => {
    const file = await fileIn();
    await writeSessionFile(file, SESSION);
    await chmod(file, 0o644);
    expect(await readSessionFile(file)).toEqual({ found: false, reason: "not-private" });
  });

  it.runIf(isPosix)("refuses a symlink, even to a private file", async () => {
    const file = await fileIn();
    await writeSessionFile(file, SESSION);
    const link = path.join(path.dirname(file), "link.json");
    await symlink(file, link);
    expect(await readSessionFile(link)).toEqual({ found: false, reason: "not-private" });
  });

  it.runIf(isPosix)("refuses a pipe without waiting for a writer", async () => {
    const file = await fileIn();
    await writeSessionFile(file, SESSION);
    await rm(file);
    execFileSync("mkfifo", ["-m", "600", file]);
    expect(await readSessionFile(file)).toEqual({ found: false, reason: "not-private" });
  });

  it("refuses a file that isn't a session", async () => {
    const file = await fileIn();
    await writeSessionFile(file, SESSION);
    await writeFile(file, JSON.stringify({ port: "4321", token: "a-token", extra: true }));
    await expect(readSessionFile(file)).rejects.toThrow();
  });

  it("is removed on exit only while it holds this workspace's session", async () => {
    const file = await fileIn();
    await writeSessionFile(file, SESSION);
    await removeSessionFile(file, { port: 1, token: "another" });
    expect(JSON.parse(await readFile(file, "utf8"))).toEqual(SESSION);
    await removeSessionFile(file, SESSION);
    expect(await readSessionFile(file)).toEqual({ found: false, reason: "missing" });
  });
});
