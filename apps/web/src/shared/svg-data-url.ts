/** Encodes SVG thumbnails for image sources across screens. */

/** Encodes generated SVG for use as an image source. */
export function svgDataUrl(svg: string): string {
  // JSON cell values can contain lone surrogates or controls that URI encoding
  // or the XML parser rejects. Repair only characters outside the XML 1.0 range.
  const xml = svg.replace(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '\ufffd');
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
}
