import fontUrl from '@openstudio/fonts/files/IBMPlexMono-Regular.woff2?url';

/** Fetches the bundled WOFF2 font bytes. */
export async function woff2Bytes(): Promise<Uint8Array> {
  const response = await fetch(fontUrl);
  if (!response.ok) throw new Error(`Could not fetch test font: HTTP ${response.status}.`);
  return new Uint8Array(await response.arrayBuffer());
}

/** Returns a minimal sfnt header identifying a TrueType font. */
export function ttfBytes(): Uint8Array {
  return new Uint8Array([0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
}
