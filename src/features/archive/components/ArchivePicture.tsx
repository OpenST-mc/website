import type { ComponentPropsWithRef } from 'react';
import { archiveImages } from '../../../lib/archive/archive-images';
import { getSafePath } from '../../../lib/archive/content-url.js';

interface ArchivePictureProps extends ComponentPropsWithRef<'img'> {
  kind: keyof typeof archiveImages;
  responsive?: string;
}

/** Select archive image variants for the current display size. */
export function ArchivePicture({ kind, responsive, ...image }: ArchivePictureProps) {
  if (!responsive) return <img {...image} />;

  const base = getSafePath(responsive);
  const { small, large, media } = archiveImages[kind];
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
