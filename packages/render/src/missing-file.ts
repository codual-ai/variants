/** True when a file system error means the file isn't there, which callers treat as a normal outcome. */
export const isMissingFile = (error: unknown): boolean =>
  error instanceof Error && "code" in error && error.code === "ENOENT";
