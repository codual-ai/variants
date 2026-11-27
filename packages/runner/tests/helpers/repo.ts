import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach } from "vitest";

const created: string[] = [];

afterEach(async () => {
  await Promise.all(created.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

/** A temporary folder, removed after each test. */
export async function tempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "variants-runner-"));
  created.push(dir);
  return dir;
}

export function gitIn(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args], {
    cwd,
    encoding: "utf8",
  }).trim();
}

export async function writeFiles(root: string, files: Readonly<Record<string, string>>) {
  for (const [rel, text] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, rel)), { recursive: true });
    await writeFile(path.join(root, rel), text);
  }
}

/** A git repository with `files` in one commit, and a separate work folder for runs. */
export async function tempRepo(files: Readonly<Record<string, string>>) {
  const repo = await tempDir();
  const workDir = await tempDir();
  gitIn(repo, "init", "--quiet", "--initial-branch=main");
  await writeFiles(repo, files);
  gitIn(repo, "add", "--all");
  gitIn(repo, "commit", "--quiet", "-m", "Start");
  return { repo, workDir, baseCommit: gitIn(repo, "rev-parse", "HEAD") };
}
