import { z } from "zod";
import type { ScreenElement } from "./screen-elements.js";

const MAX_FILES = 2_000;
const MAX_FILE_CHARS = 1_000_000;
const MAX_VARIANTS = 12;
const VARIANT_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;
const ALIAS_PREFIX = /^[@#~$][\w@#~$-]*\/$/;

/** Whether a pattern can be used as a folder prefix by the React Native renderer. */
export const isAliasPrefix = (prefix: string) => ALIAS_PREFIX.test(prefix);

const MAX_PATH_CHARS = 500;
const PATH_RULE = "file paths are relative, use forward slashes, and have no '.', '..' or hidden (dot) parts";

/** A relative path inside the screen's files, with forward slashes, never climbing out. */
export const isRelativePath = (rel: string) =>
  rel.length <= MAX_PATH_CHARS &&
  !rel.includes("\\") &&
  !rel.includes("\0") &&
  // Hidden files (.babelrc, .env) could change how the harness builds, so a job can't carry them.
  rel.split("/").every((part) => part !== "" && !part.startsWith("."));

const filePathSchema = z.string().refine(isRelativePath, `The ${PATH_RULE}.`);

/** A folder inside the screen's files, ending in a slash, or "" for the top. */
const folderSchema = z
  .string()
  .refine(
    (folder) => folder === "" || (folder.endsWith("/") && isRelativePath(folder.slice(0, -1))),
    "Alias folders are relative and end in '/', or are empty for the top folder.",
  );

// Keys are checked here rather than by the record's key schema, whose errors don't say which path failed.
const filesSchema = z.record(z.string(), z.string().max(MAX_FILE_CHARS)).superRefine((files, context) => {
  const paths = Object.keys(files);
  if (paths.length > MAX_FILES) {
    context.addIssue({ code: "custom", message: `A job can carry at most ${MAX_FILES} files.` });
  }
  for (const rel of paths.filter((rel) => !isRelativePath(rel))) {
    context.addIssue({ code: "custom", message: `${JSON.stringify(rel)}: ${PATH_RULE}.` });
  }
});

// A file inside an asset catalog folder, such as `App/Assets.xcassets/Logo.imageset/logo.png`.
const IN_ASSET_CATALOG = /(?:^|\/)[^/]+\.xcassets\/./;

const assetsSchema = z
  .record(
    z.string(),
    z.custom<Uint8Array>((value) => value instanceof Uint8Array),
  )
  .superRefine((assets, context) => {
    for (const rel of Object.keys(assets).filter(
      (rel) => !isRelativePath(rel) || !IN_ASSET_CATALOG.test(rel),
    )) {
      context.addIssue({
        code: "custom",
        message: `${JSON.stringify(rel)}: assets are files in a .xcassets folder.`,
      });
    }
  });

export const appearanceSchema = z.enum(["light", "dark"]);

export const variantInputSchema = z.strictObject({
  id: z.string().regex(VARIANT_ID, "Variant ids use letters, digits, '-' and '_', up to 64 characters."),
  files: filesSchema,
});

export const renderJobSchema = z
  .strictObject({
    /** The screen's file, which exports the component to render. */
    entry: filePathSchema,
    /** The export of `entry` to render. */
    component: z.string().regex(IDENTIFIER).default("default"),
    /** The screen and the design-system files it needs, path to text. */
    files: filesSchema,
    /** Import prefixes the app maps to folders, such as `{ "@/": "src/" }`. */
    aliases: z
      .record(z.string().regex(ALIAS_PREFIX, "An alias is a prefix such as '@/'."), folderSchema)
      .default({}),
    /** SwiftUI: the files of the app's asset catalogs, path to bytes, which the host app compiles as its own. */
    assets: assetsSchema.default({}),
    variants: z.array(variantInputSchema).min(1).max(MAX_VARIANTS),
    /** A simulator device type, such as "iPhone 16". */
    device: z.string().min(1).max(100),
    appearance: appearanceSchema,
  })
  .superRefine((job, context) => {
    if (!Object.hasOwn(job.files, job.entry)) {
      context.addIssue({ code: "custom", message: `The entry ${job.entry} is not among the files.` });
    }
    const clashes = new Set<string>();
    for (const variant of job.variants) {
      const clash = caseClash([...Object.keys(job.files), ...Object.keys(variant.files)]);
      if (clash !== undefined) clashes.add(`${clash.join(" and ")} differ only by case.`);
    }
    for (const message of clashes) context.addIssue({ code: "custom", message });
    const ids = new Set<string>();
    for (const variant of job.variants) {
      if (ids.has(variant.id))
        context.addIssue({ code: "custom", message: `Variant ${variant.id} appears twice.` });
      ids.add(variant.id);
    }
  });

/** Two different paths that name the same file on a case-insensitive disk, such as macOS's. */
function caseClash(paths: readonly string[]): [string, string] | undefined {
  const seen = new Map<string, string>();
  for (const rel of paths) {
    const earlier = seen.get(rel.toLowerCase());
    if (earlier !== undefined && earlier !== rel) return [earlier, rel];
    seen.set(rel.toLowerCase(), rel);
  }
  return undefined;
}

export type Appearance = z.infer<typeof appearanceSchema>;
export type RenderJobInput = z.input<typeof renderJobSchema>;
export type RenderJob = z.infer<typeof renderJobSchema>;
export type VariantInput = z.infer<typeof variantInputSchema>;

export type RenderResult =
  | { variantId: string; png: Uint8Array; durationMs: number; elements: readonly ScreenElement[] }
  /** `crashDetail`, when the app crashed: the crash report's summary, for the agent that fixes the code. */
  | { variantId: string; error: string; crashDetail?: string };

/** Parses a job, or throws one error that lists every problem. */
export function parseJob(input: unknown): RenderJob {
  const parsed = renderJobSchema.safeParse(input);
  if (parsed.success) return parsed.data;
  const problems = parsed.error.issues.map((issue) => {
    const where = issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
    return `${where}${issue.message.replace(/\.$/, "")}`;
  });
  throw new Error(`The render job is not valid: ${problems.join("; ")}.`);
}
