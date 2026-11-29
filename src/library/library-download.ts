/** Sends stored projects, recovery text and backup archives to the browser's download link. */

import type { ChartRecord } from '../store/types';

const OBJECT_URL_LIFETIME_MS = 1000;

/** Triggers a browser file download for `bytes` with the given filename and MIME type. */
export function downloadBytes(bytes: Uint8Array, name: string, type: string): void {
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  try {
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), OBJECT_URL_LIFETIME_MS);
  }
}

/** Downloads a chart's stored text unchanged as UTF-8, including unreadable and newer files. */
export function downloadChartFile({ meta, body }: ChartRecord): void {
  const readable = meta.status === 'ok';
  const type = readable ? 'application/json' : 'text/plain;charset=utf-8';
  const name = readable ? 'openchart.studio.json' : `${meta.id}.txt`;
  downloadBytes(new TextEncoder().encode(body), name, type);
}
