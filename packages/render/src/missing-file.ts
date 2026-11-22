import { readFile } from "node:fs/promises";

/** True when a file system error means the file isn't there, which callers treat as a normal outcome. */
export const isMissingFile = (error: unknown): boolean =>
  error instanceof Error && "code" in error && error.code === "ENOENT";

/** The file's text, or "" if it isn't there. */
export async function readIfThere(file: string): Promise<string> {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    if (isMissingFile(error)) return "";
    throw error;
  }
}
