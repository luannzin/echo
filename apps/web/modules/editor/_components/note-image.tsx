"use client";

import { useEffect, useState } from "react";
import { copy } from "@/shared/lib/i18n";
import { imageUrl, type ShownImage } from "@/shared/lib/images";

/**
 * A picture stored in echo, drawn in the preview. Sized from the moment it mounts — the stored width
 * and height go on the `<img>` — so the preview does not jump as the bytes arrive.
 */
export const NoteImage = ({ id, alt }: { id: string; alt: string }): React.ReactElement | null => {
  // Undefined while it is being read, null once it is known not to be there.
  const [image, setImage] = useState<ShownImage | null | undefined>(undefined);

  useEffect(() => {
    let alive = true;
    void imageUrl(id).then((found) => {
      if (alive) setImage(found);
    });
    return () => {
      alive = false;
    };
  }, [id]);

  if (image === undefined) return null;
  if (image === null) {
    return (
      <span className="my-2 block rounded-lg border border-dashed px-3 py-2 text-muted-foreground text-sm">
        {copy().editor.imageMissing}
      </span>
    );
  }
  return (
    <img
      src={image.url}
      alt={alt}
      width={image.width}
      height={image.height}
      className="my-2 h-auto max-w-full rounded-lg"
    />
  );
};
