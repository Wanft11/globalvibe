import type { ProductImage } from '../domain/types';

/** Reviewing a visual risk must not remove the user's photo from the editor. */
export function productPreviewSource(image?: ProductImage, showOriginal = false): string | undefined {
  if (!image) return undefined;
  if (image.cleanSrc && !showOriginal) return image.cleanSrc;
  return image.dataUrl || image.src;
}
