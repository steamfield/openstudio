/** The same requested width and effective display spec for browser and static output. */
import { type ImageOptions, imageSize, imageSpec } from './export-options';
import type { SupportedSpec } from './spec-kind';
import { staticImage } from './table/static-image';

/** Resolve the host once. A missing height leaves it to the rendered content.
 * @throws {TableImageSizeError} When the full table would exceed the image budget.
 */
export function exportFrame(
  source: SupportedSpec,
  options: ImageOptions,
  previewWidth: number,
  target: 'image' | 'iframe' = 'image',
) {
  const size = imageSize(options);
  const width = size.width ?? previewWidth;
  const spec = imageSpec(source, options);
  return { width, height: size.height, spec: target === 'image' ? staticImage(spec, width) : spec };
}
