import type { ComponentPropsWithRef } from "react";

import { ARCHIVE_IMAGES } from "../lib/archive-images";
import { getSafePath } from "../lib/logic";

interface ArchivePictureProps extends ComponentPropsWithRef<"img"> {
  kind: keyof typeof ARCHIVE_IMAGES;
  responsive?: string;
}

export function ArchivePicture({ kind, responsive, ...image }: ArchivePictureProps) {
  if (!responsive) return <img {...image} />;

  const base = getSafePath(responsive);
  const { small, large, media } = ARCHIVE_IMAGES[kind];
  return (
    <picture className="contents">
      <source type="image/avif" media={media} srcSet={`${base}/${small}.avif`} />
      <source type="image/avif" srcSet={`${base}/${large}.avif`} />
      <source type="image/webp" media={media} srcSet={`${base}/${small}.webp`} />
      <source type="image/webp" srcSet={`${base}/${large}.webp`} />
      <img {...image} />
    </picture>
  );
}
