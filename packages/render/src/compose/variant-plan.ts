import { randomUUID } from "node:crypto";
import path from "node:path";
import type { RenderJob, VariantInput } from "../job.js";
import type { VariantModule } from "./harness-project.js";
import { readKotlin } from "./kotlin-source.js";
import { planKotlinStubs, type ResourceNeeds } from "./stubs.js";

/** A medium phone, as Robolectric qualifiers: width and height in dp, then density. */
export const COMPOSE_DEFAULT_DEVICE = "w411dp-h891dp-420dpi";
export const DEVICE = /^(w\d{3,4}dp-h\d{3,4}dp)-((?:l|m|tv|h|x{1,3}h)dpi|\d{3}dpi)$/;
const FUNCTION = /\bfun\s+(\w+)\s*\(/g;
const PREVIEW = /@(?:androidx\.compose\.ui\.tooling\.preview\.)?Preview\b/;
const PRIVATE = /\bprivate(\s+)(?:[a-z]+\s+)*$/;
// How far before `fun` its annotations and modifiers can reach; bounded, so scanning a file stays linear.
const HEADER_CHARS = 1_000;

export type Planned =
  | { variant: VariantInput; module: VariantModule; resources: ResourceNeeds }
  | { variant: VariantInput; error: string };

/** The variant's module, or why it can't build: its files with the job's beneath, plus stubs and the entry. */
export function planVariant(job: RenderJob, variant: VariantInput, index: number): Planned {
  const files = new Map([...Object.entries(job.files), ...Object.entries(variant.files)]);
  try {
    const entryText = files.get(job.entry) ?? "";
    const entry = readKotlin(entryText);
    const component = job.component === "default" ? previewOf(job.entry, entry.code) : job.component;
    if (!new RegExp(`\\bfun\\s+(?:<[^>]*>\\s*)?\`?${component}\`?\\s*\\(`).test(entry.code)) {
      throw new Error(`${job.entry} has no function named ${component}.`);
    }
    // A preview is usually private to its file; the harness's copy makes it reachable from the entry.
    files.set(job.entry, withoutPrivate(entryText, entry.code, component));
    const stubs = planKotlinStubs([...files]);
    const sources = new Map([
      ...[...files]
        .filter(([rel]) => rel.endsWith(".kt"))
        .map(([rel, text]) => [`main/kotlin/screen/${rel}`, text] as const),
      ...[...stubs.files].map(([rel, text]) => [`main/kotlin/stubs/${rel}`, text] as const),
      ...entrySources(call(entry.packageName, component)),
    ]);
    const [size, density] = DEVICE.exec(job.device)?.slice(1) ?? [];
    const qualifiers = job.appearance === "dark" ? `${size}-night-${density}` : job.device;
    const module = { index, renderId: `${variant.id}-${randomUUID()}`, sources, qualifiers };
    return { variant, module, resources: stubs.resources };
  } catch (error) {
    return { variant, error: error instanceof Error ? error.message : String(error) };
  }
}

/** Each function in the code: its name, and the annotations and modifiers written before it. */
function functions(code: string) {
  return [...code.matchAll(FUNCTION)].map((match) => {
    const before = code.slice(Math.max(0, match.index - HEADER_CHARS), match.index);
    // The header starts after whatever ended the previous declaration or statement.
    const start = Math.max(before.lastIndexOf("}"), before.lastIndexOf(";"), before.lastIndexOf("{")) + 1;
    return { name: match[1] ?? "", header: before.slice(start), at: match.index };
  });
}

/** The entry's `@Preview` composable: its only one, or else the one named after the file. */
function previewOf(entry: string, code: string): string {
  const previews = functions(code)
    .filter(({ header }) => PREVIEW.test(header))
    .map(({ name }) => name);
  if (previews.length === 1 && previews[0] !== undefined) return previews[0];
  const base = path.posix.basename(entry, ".kt");
  const named = previews.filter((name) => name.startsWith(base));
  if (named.length === 1 && named[0] !== undefined) return named[0];
  throw new Error(
    previews.length === 0
      ? `${entry} has no @Preview composable; name the composable to render with \`component\`.`
      : `${entry} has ${previews.length} @Preview composables (${previews.join(", ")}) and none is named after the file; name one with \`component\`.`,
  );
}

/** The text with `private` on the component's declaration made `internal`, found in the comment-free code. */
function withoutPrivate(text: string, code: string, component: string): string {
  const declaration = functions(code).find(({ name }) => name === component);
  const modifier = declaration === undefined ? null : PRIVATE.exec(declaration.header);
  if (declaration === undefined || modifier === null) return text;
  const at = declaration.at - declaration.header.length + modifier.index;
  return `${text.slice(0, at)}internal${text.slice(at + "private".length)}`;
}

/** A call to the entry composable, with every name quoted so package parts such as `in` stay valid. */
const call = (packageName: string, component: string) =>
  [...(packageName === "" ? [] : packageName.split(".")), component].map((part) => `\`${part}\``).join(".");

/** The variant's entry, which the render server loads: the screen on a full-size canvas, as a device shows it. */
export const entrySources = (screenCall: string) =>
  new Map([
    [
      "main/kotlin/variance/Entry.kt",
      [
        "import androidx.compose.foundation.layout.Box",
        "import androidx.compose.foundation.layout.fillMaxSize",
        "import androidx.compose.runtime.Composable",
        "import androidx.compose.ui.Modifier",
        "",
        "object VarianceEntry {",
        `    val content: @Composable () -> Unit = { Box(Modifier.fillMaxSize()) {${screenCall === "" ? "" : ` ${screenCall}() `}} }`,
        "}",
        "",
      ].join("\n"),
    ],
  ]);
