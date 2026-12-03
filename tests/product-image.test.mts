import { test } from 'node:test';
import assert from 'node:assert/strict';
import { productPreviewSource } from '../src/lib/product-image.ts';

test('uploaded images remain available to previews even without a clean replacement', () => {
  const image = { src: 'blob:uploaded-product', dataUrl: 'data:image/jpeg;base64,uploaded', name: 'Product.jpg' };
  assert.equal(productPreviewSource(image), image.dataUrl);
  assert.equal(productPreviewSource({ ...image, dataUrl: undefined }), image.src);
  assert.equal(productPreviewSource(image, true), image.dataUrl);
});

test('clean-demo comparison uses the correct image and never mutates the original', () => {
  const image = { src: '/original.webp', cleanSrc: '/clean.webp', name: 'Demo' };
  assert.equal(productPreviewSource(image), '/clean.webp');
  assert.equal(productPreviewSource(image, true), '/original.webp');
  assert.equal(productPreviewSource(undefined), undefined);
  assert.equal(image.src, '/original.webp');
});
