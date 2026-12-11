/** Encodes SVG thumbnails for image sources across screens. */

/** Encodes generated SVG for use as an image source. */
export function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
