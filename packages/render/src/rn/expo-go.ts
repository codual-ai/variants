import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { isMissingFile } from "../missing-file.js";

export interface HostAppSource {
  version: string;
  url: string;
  /** The archive's SHA-256; anything else is refused before it is installed. */
  sha256: string;
}

/** The prebuilt host app, matching the harness's Expo SDK. Only this exact build is installed. */
export const EXPO_GO = {
  bundleId: "host.exp.Exponent",
  version: "58.0.7",
  url: "https://github.com/expo/expo-go-releases/releases/download/Expo-Go-58.0.7/Expo-Go-58.0.7.tar.gz",
  sha256: "17ab20f856c72690a750e79826ab5c90550a1441b1d1d67db6cd252af979b903",
} as const;

export const EXPO_GO_FOLDER = "expo-go";

/**
 * The Expo Go app for the simulator, downloaded into the cache once. The archive is unpacked into a staging
 * folder and only moved into place once its checksum matches. Aborting `signal` stops the download.
 */
export async function ensureExpoGo(
  cacheDir: string,
  source: HostAppSource = EXPO_GO,
  signal?: AbortSignal,
): Promise<string> {
  const folder = path.join(cacheDir, EXPO_GO_FOLDER, source.version);
  const app = path.join(folder, "Expo Go.app");
  if (await isFolder(app)) return app;
  const staging = path.join(folder, "download");
  await rm(staging, { recursive: true, force: true });
  await mkdir(staging, { recursive: true });
  try {
    const sha256 = await download(source.url, staging, signal);
    if (sha256 !== source.sha256) {
      throw new Error(
        `The Expo Go download doesn't match its checksum (got ${sha256}), so it wasn't installed.`,
      );
    }
  } catch (error) {
    await rm(staging, { recursive: true, force: true });
    throw error;
  }
  await rename(staging, app);
  return app;
}

/** Unpacks the archive at `url` into `into` and returns the archive's SHA-256. */
async function download(url: string, into: string, signal: AbortSignal | undefined): Promise<string> {
  const response = await fetch(url, { signal: signal ?? null });
  if (!response.ok || response.body === null) {
    throw new Error(
      `Couldn't download Expo Go (HTTP ${response.status}). Check the connection and try again.`,
    );
  }
  const tar = spawn("tar", ["-xzf", "-", "-C", into], { stdio: ["pipe", "ignore", "pipe"] });
  let errors = "";
  tar.stderr.on("data", (chunk: Buffer) => {
    errors += chunk.toString();
  });
  const exited = new Promise<void>((resolve, reject) => {
    tar.on("error", reject);
    tar.on("close", (code) =>
      code === 0
        ? resolve()
        : reject(new Error(`Couldn't unpack Expo Go: ${errors.trim() || `tar exited ${code}`}`)),
    );
  });
  const hash = createHash("sha256");
  const hashing = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      hash.update(chunk);
      done(null, chunk);
    },
  });
  await Promise.all([pipeline(Readable.fromWeb(response.body), hashing, tar.stdin), exited]);
  return hash.digest("hex");
}

async function isFolder(location: string): Promise<boolean> {
  try {
    return (await stat(location)).isDirectory();
  } catch (error) {
    if (isMissingFile(error)) return false;
    throw error;
  }
}
