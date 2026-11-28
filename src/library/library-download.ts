/** Sends a stored project or its recovery text to the browser's download link. */

import type { ChartRecord } from '../store/types';

const OBJECT_URL_LIFETIME_MS = 1000;

/** Downloads a chart's stored text unchanged, including unreadable and newer files. */
export function downloadChartFile({ meta, body }: ChartRecord) {
  const readable = meta.status === 'ok';
  const type = readable ? 'application/json' : 'text/plain;charset=utf-8';
  const url = URL.createObjectURL(new Blob([body], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = readable ? 'openchart.studio.json' : `${meta.id}.txt`;
  try {
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), OBJECT_URL_LIFETIME_MS);
  }
}
