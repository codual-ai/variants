import { type ReactNode, useEffect, useState } from "react";

/**
 * A layer laid over the screenshot at `src` exactly as `object-fit: cover` shows it: scaled to cover the screen and
 * centered, its overflow cut off. A box placed in fractions of the picture inside it sits where the picture shows it.
 * Until the picture's size is known, it covers the screen.
 */
export function PictureFrame({ src, children }: { readonly src: string; readonly children: ReactNode }) {
  const aspect = usePictureAspect(src);
  return (
    <div
      className="pointer-events-none absolute top-1/2 left-1/2 min-h-full min-w-full -translate-x-1/2 -translate-y-1/2 [&>*]:pointer-events-auto"
      style={aspect === undefined ? undefined : { aspectRatio: aspect }}
    >
      {children}
    </div>
  );
}

/** The picture's width over its height, once it has loaded. */
export function usePictureAspect(src: string): number | undefined {
  const [loaded, setLoaded] = useState<{ readonly src: string; readonly aspect: number }>();
  useEffect(() => {
    const picture = new Image();
    picture.onload = () => {
      if (picture.naturalHeight > 0) setLoaded({ src, aspect: picture.naturalWidth / picture.naturalHeight });
    };
    picture.src = src;
    return () => {
      picture.onload = null;
    };
  }, [src]);
  return loaded?.src === src ? loaded.aspect : undefined;
}
