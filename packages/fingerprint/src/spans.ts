import type { CodeSpan } from "./facts.js";

/** By file and offset; facts without a span keep their given order, after the rest. */
export function inSourceOrder<T extends { span?: CodeSpan | undefined }>(items: readonly T[]): T[] {
  return [...items].sort((first, second) => {
    if (first.span === undefined || second.span === undefined) {
      return Number(first.span === undefined) - Number(second.span === undefined);
    }
    if (first.span.file !== second.span.file) return first.span.file < second.span.file ? -1 : 1;
    return first.span.start - second.span.start;
  });
}

export type Place = "inside" | "before" | "after" | "elsewhere";

/** Where a span sits against the selection: wholly inside it, starting before or after it, or in another file. */
export function placeOf(span: CodeSpan | undefined, selection: CodeSpan): Place {
  if (span === undefined || span.file !== selection.file) return "elsewhere";
  if (span.start >= selection.start && span.end <= selection.end) return "inside";
  return span.start < selection.start ? "before" : "after";
}

/** Whether `span` contains the selection, so the selected part sits somewhere below it. */
export const holds = (span: CodeSpan, selection: CodeSpan): boolean =>
  span.file === selection.file && span.start <= selection.start && span.end >= selection.end;
