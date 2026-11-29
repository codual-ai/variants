import { constants } from "node:fs";
import { type FileHandle, mkdir, open, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { runsFolderFor } from "@codual/variants-runner";
import { z } from "zod";

const SESSION_FILE = "session.json";
const PRIVATE_FILE = 0o600;
const PRIVATE_FOLDER = 0o700;
const GROUP_OR_OTHER = 0o077;

const sessionSchema = z.strictObject({
  port: z.int().min(1).max(65_535),
  token: z.string().min(1),
});

/** A running workspace's port and token, which sign a local client in to its API. */
export type WorkspaceSession = z.infer<typeof sessionSchema>;

export type SessionLookup =
  | { found: true; session: WorkspaceSession }
  | { found: false; reason: "missing" | "not-private" };

/** Where a repository's running workspace keeps its session: beside its runs in the cache folder. */
export const sessionFileFor = (realRepo: string) => path.join(runsFolderFor(realRepo), SESSION_FILE);

/** Writes the session readable by this user only, replacing any file a stopped workspace left. */
export async function writeSessionFile(file: string, session: WorkspaceSession) {
  await mkdir(path.dirname(file), { recursive: true, mode: PRIVATE_FOLDER });
  // A fresh file, renamed into place, so the mode of a file already there never carries over.
  const fresh = `${file}.${process.pid}`;
  await writeFile(fresh, JSON.stringify(session), { mode: PRIVATE_FILE, flag: "wx" });
  await rename(fresh, file);
}

/** Removes the session file if it still holds this session, so a second workspace's file stays. */
export async function removeSessionFile(file: string, session: WorkspaceSession) {
  const text = await readFile(file, "utf8").catch((error: unknown) => {
    if (isCode(error, "ENOENT")) return undefined;
    throw error;
  });
  if (text === JSON.stringify(session)) await rm(file, { force: true });
}

/**
 * The session a workspace wrote, or why there is none to use: no file, or one that isn't a regular file only this
 * user can read. It doesn't say whether the workspace is still running; connecting does.
 */
export async function readSessionFile(file: string): Promise<SessionLookup> {
  const handle = await openUnlinked(file);
  if (typeof handle === "string") return { found: false, reason: handle };
  try {
    if (!isPrivate(await handle.stat())) return { found: false, reason: "not-private" };
    return { found: true, session: sessionSchema.parse(JSON.parse(await handle.readFile("utf8"))) };
  } finally {
    await handle.close();
  }
}

/**
 * Opens the file itself, never what a symlink there points at, which counts as not private; without blocking, so
 * a pipe put there fails the regular-file check instead of waiting for a writer.
 */
function openUnlinked(file: string): Promise<FileHandle | "missing" | "not-private"> {
  return open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK).catch(
    (error: unknown) => {
      if (isCode(error, "ENOENT")) return "missing";
      if (isCode(error, "ELOOP")) return "not-private";
      throw error;
    },
  );
}

// Windows has no owner or mode bits to check; its user folders are private already.
function isPrivate(stats: { isFile(): boolean; mode: number; uid: number }): boolean {
  if (!stats.isFile()) return false;
  if (process.getuid === undefined) return true;
  return stats.uid === process.getuid() && (stats.mode & GROUP_OR_OTHER) === 0;
}

/** Whether `error` is a Node error with this code, such as "ENOENT". */
export const isCode = (error: unknown, code: string) =>
  error instanceof Error && "code" in error && error.code === code;
