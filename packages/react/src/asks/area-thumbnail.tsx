import { useState } from "react";
import type { Rect } from "../types.js";

const THUMB_HEIGHT = 20;
const MAX_THUMB_WIDTH = 48;

/** A small picture of `rect` cut from the preview at `src`, by showing only that part of it. */
export function AreaThumbnail({ src, rect }: { readonly src: string; readonly rect: Rect }) {
  // The preview's width over its height, known once it loads.
  const [aspect, setAspect] = useState(1);
  const cropAspect = (rect.width * aspect) / rect.height;
  const width = Math.min(MAX_THUMB_WIDTH, THUMB_HEIGHT * cropAspect);
  const height = width / cropAspect;
  const scaledWidth = width / rect.width;
  const scaledHeight = height / rect.height;
  return (
    <span
      aria-hidden
      className="relative shrink-0 overflow-hidden rounded-sm border border-border bg-muted"
      style={{ width, height }}
    >
      <img
        src={src}
        alt=""
        onLoad={(event) => setAspect(event.currentTarget.naturalWidth / event.currentTarget.naturalHeight)}
        className="absolute max-w-none"
        style={{
          width: scaledWidth,
          height: scaledHeight,
          left: -rect.x * scaledWidth,
          top: -rect.y * scaledHeight,
        }}
      />
    </span>
  );
}
