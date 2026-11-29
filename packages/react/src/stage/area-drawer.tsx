import { type PointerEvent, type ReactNode, useEffect, useState } from "react";
import type { Point, Rect } from "../types.js";
import { coverToPicture, dragFrame, isDrag } from "./marquee.js";

interface Drag {
  readonly start: Point;
  readonly end: Point;
  /** Whether it moved far enough to draw, rather than being a click on what's under it. */
  readonly isDrawing: boolean;
}

/** Where the pointer is over the screen, in pixels from its top-left corner. */
const pointIn = (event: PointerEvent<HTMLElement>): Point => {
  const box = event.currentTarget.getBoundingClientRect();
  return { x: event.clientX - box.left, y: event.clientY - box.top };
};

/**
 * Over the screen while selecting: pressing and dragging draws a rectangle, and letting go selects that area. A press
 * that barely moves stays a click on the part under it; Escape cancels a drag.
 */
export function AreaDrawer({
  onDraw,
  children,
}: {
  readonly onDraw: (frame: Rect) => void;
  readonly children: ReactNode;
}) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const isDragging = drag !== null;
  useEffect(() => {
    if (!isDragging) return;
    const cancel = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Escape ends only the drag, not the Selector.
      event.stopPropagation();
      setDrag(null);
    };
    window.addEventListener("keydown", cancel, true);
    return () => window.removeEventListener("keydown", cancel, true);
  }, [isDragging]);
  return (
    <div
      className="absolute inset-0 touch-none select-none"
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        const start = pointIn(event);
        setDrag({ start, end: start, isDrawing: false });
      }}
      onPointerMove={(event) => {
        if (drag === null) return;
        const end = pointIn(event);
        const isDrawing = drag.isDrawing || isDrag(drag.start, end);
        // Once it draws, the release comes back here, so it never clicks the part it ends over.
        if (isDrawing && !drag.isDrawing) event.currentTarget.setPointerCapture?.(event.pointerId);
        setDrag({ ...drag, end, isDrawing });
      }}
      onPointerUp={(event) => {
        if (drag?.isDrawing) {
          const box = event.currentTarget.getBoundingClientRect();
          const frame = dragFrame(drag.start, pointIn(event), box);
          // The screenshot beside this layer fills the screen cropped to cover it; the frame is of the screenshot.
          const picture = event.currentTarget.parentElement?.querySelector("img");
          const isLoaded = picture != null && picture.naturalWidth > 0 && picture.naturalHeight > 0;
          if (frame !== null)
            onDraw(
              isLoaded
                ? coverToPicture(frame, box, { width: picture.naturalWidth, height: picture.naturalHeight })
                : frame,
            );
        }
        setDrag(null);
      }}
      onPointerCancel={() => setDrag(null)}
    >
      {children}
      {drag?.isDrawing && <Marquee drag={drag} />}
    </div>
  );
}

/** The rectangle being drawn. */
function Marquee({ drag }: { readonly drag: Drag }) {
  const { start, end } = drag;
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute rounded-sm border-2 border-variants-selection bg-variants-selection/10"
      style={{
        left: Math.min(start.x, end.x),
        top: Math.min(start.y, end.y),
        width: Math.abs(end.x - start.x),
        height: Math.abs(end.y - start.y),
      }}
    />
  );
}
