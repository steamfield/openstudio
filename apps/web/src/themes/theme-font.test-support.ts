import { readFileSync } from 'node:fs';

/** The real WOFF2 file the theme store, import and backup tests upload. */
export const fontBytes = new Uint8Array(
  readFileSync(new URL(import.meta.resolve('@openstudio/fonts/files/IBMPlexMono-Regular.woff2'))),
);
