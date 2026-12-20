import type { TreeData } from "../tree/tree-data.js";
import type { Turn } from "./use-thread.js";

interface ReplyBubbleProps {
  readonly data: TreeData;
  readonly turn: Turn;
}

/**
 * The agent's reply, on the left over its variants: what one of them changed and why. It's the one on the phone, or
 * else the one gone on from, or the first.
 */
export function ReplyBubble({ data: { previewing, details }, turn: { ask, wentOn } }: ReplyBubbleProps) {
  const subject = ask.variants.includes(previewing) ? previewing : (wentOn ?? ask.variants[0]);
  const note = subject === undefined ? undefined : details[subject]?.summary;
  if (!note) return null;
  return (
    <p
      data-variants-part="reply-bubble"
      className="max-w-4/5 self-start rounded-2xl rounded-bl-sm bg-muted px-3.5 py-2 text-pretty wrap-anywhere"
    >
      <span className="sr-only">Reply: </span>
      {note}
    </p>
  );
}
