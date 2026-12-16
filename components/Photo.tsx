"use client";

import Image, { type ImageProps } from "next/image";
import { useEffect, useRef, useState } from "react";

/** An image resized for the visitor's screen. If resizing fails, the original file is shown instead. */
export function Photo(props: Omit<ImageProps, "src"> & { src: string }) {
  const ref = useRef<HTMLImageElement>(null);
  const [failed, setFailed] = useState(false);

  // It may have failed before this code was running to hear about it.
  useEffect(() => {
    const img = ref.current;
    if (img?.complete && !img.naturalWidth && img.currentSrc) setFailed(true);
  }, []);

  return <Image {...props} ref={ref} unoptimized={failed} onError={() => setFailed(true)} />;
}
