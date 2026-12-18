import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { workingRevision } from "../src/server/repo.js";

let repo = "";
const git = (...args: string[]) =>
  execFileSync("git", ["-c", "user.name=T", "-c", "user.email=t@example.com", ...args], { cwd: repo });
const write = (text: string, name = "Home.swift") => writeFile(path.join(repo, name), text);

beforeEach(async () => {
  repo = await mkdtemp(path.join(tmpdir(), "variants-revision-"));
  git("init", "-q");
  await write("one");
  git("add", ".");
  git("commit", "-qm", "First");
});
afterEach(() => rm(repo, { recursive: true, force: true }));

it("names the working folder the same until a file in it changes, tracked or not", async () => {
  const committed = await workingRevision(repo);
  expect(await workingRevision(repo)).toBe(committed);
  await write("two");
  const edited = await workingRevision(repo);
  expect(edited).not.toBe(committed);
  await write("three!");
  const editedAgain = await workingRevision(repo);
  expect(editedAgain).not.toBe(edited);
  await write("new", "A new file.swift");
  expect(await workingRevision(repo)).not.toBe(editedAgain);
});

it("names a deleted file's folder differently", async () => {
  const committed = await workingRevision(repo);
  await rm(path.join(repo, "Home.swift"));
  expect(await workingRevision(repo)).not.toBe(committed);
});
