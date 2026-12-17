/**
 * Places a social target's chart raster into its final image: decodes the engine's PNG, checks
 * its pixels, copies it once at native size onto the theme background at the recipe's offset,
 * and checks the encoded result. Nothing is scaled, cropped or stretched.
 */
import { ProjectFormatError } from '@openstudio/core/errors';
import type { SocialFrame } from '@openstudio/core/social-frame';
import type { SocialTarget } from '@openstudio/core/social-sizes';

/**
 * The target's final PNG with `chart` placed on `background`.
 * @throws {ProjectFormatError} When the chart or the final image decodes at other dimensions
 * than the recipe gives, naming the target with both sizes.
 * @throws {DOMException} When `signal` aborts.
 * @throws {Error} When the browser cannot decode or encode a PNG.
 */
export async function placeInFrame(
  chart: Blob,
  frame: SocialFrame,
  target: SocialTarget,
  background: string,
  signal: AbortSignal,
): Promise<Blob> {
  const expected = {
    width: Math.round(frame.width * frame.density),
    height: Math.round(frame.height * frame.density),
  };
  const bitmap = await createImageBitmap(chart);
  let canvas: HTMLCanvasElement;
  try {
    signal.throwIfAborted();
    refuseMismatch(target, 'chart', bitmap, expected);
    canvas = composed(bitmap, frame, target, background);
  } finally {
    bitmap.close();
  }
  const image = await encodedPng(canvas);
  signal.throwIfAborted();
  const decoded = await createImageBitmap(image);
  try {
    refuseMismatch(target, 'image', decoded, target);
  } finally {
    decoded.close();
  }
  signal.throwIfAborted();
  return image;
}

/** @throws {ProjectFormatError} When `actual` is not exactly `expected`. */
function refuseMismatch(
  target: SocialTarget,
  part: 'chart' | 'image',
  actual: { width: number; height: number },
  expected: { width: number; height: number },
): void {
  if (actual.width === expected.width && actual.height === expected.height) return;
  throw new ProjectFormatError(
    `${target.name} made a ${actual.width} by ${actual.height} ${part} instead of ${expected.width} by ${expected.height} pixels.`,
  );
}

/** A canvas of the target's size filled with `background`, with `chart` drawn 1:1 at the offset. */
function composed(
  chart: ImageBitmap,
  frame: SocialFrame,
  target: SocialTarget,
  background: string,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = target.width;
  canvas.height = target.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser cannot draw a canvas.');
  context.fillStyle = background;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(chart, frame.left, frame.top);
  return canvas;
}

/** @throws {Error} When the browser cannot encode the canvas as PNG. */
function encodedPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob?.type === 'image/png') resolve(blob);
      else reject(new Error('This browser could not encode the image as PNG.'));
    }, 'image/png');
  });
}
