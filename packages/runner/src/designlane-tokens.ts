import {
  codeSpanSchema,
  type FileTokens,
  fileTokensSchema,
  tokenRefSchema,
  typeValueSchema,
} from "@codual/variants-fingerprint";
import { z } from "zod";

// Designlane reports a library-theme use it can't resolve as `value: null, unresolved: true`, and an app-theme use
// with `themed: true`. The fingerprint reads a missing value as unresolved and needs neither flag, so null becomes
// absent and the flags are stripped (zod objects drop unknown keys).
const designlaneUse = <Value extends z.ZodType>(value: Value) =>
  z
    .object({ token: tokenRefSchema.optional(), value: value.nullable().optional(), span: codeSpanSchema })
    .transform(({ value, ...use }) => (value === null || value === undefined ? use : { ...use, value }));

const designlaneTokensSchema = z.object({
  framework: fileTokensSchema.shape.framework,
  colors: z.array(designlaneUse(z.string())),
  typeStyles: z.array(designlaneUse(typeValueSchema)),
  fonts: z.array(designlaneUse(z.string())),
  spacing: z.array(designlaneUse(z.number())),
  radii: z.array(designlaneUse(z.number())),
});

/** Designlane's `app.tokensIn(path)` result as the fingerprint's `FileTokens`. */
export function fileTokensFromDesignlane(tokens: unknown): FileTokens {
  return fileTokensSchema.parse(designlaneTokensSchema.parse(tokens));
}
