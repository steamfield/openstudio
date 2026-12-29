/** Sends stored projects, recovery text and backup archives to the browser's download link. */

import type { ChartRecord } from '@openstudio/library/types';
import { projectFileName } from '../charts/project-filename';
import { downloadBlob } from '../shared/download';

/** Triggers a browser file download for `bytes` with the given filename and MIME type. */
export function downloadBytes(bytes: Uint8Array, name: string, type: string): void {
  downloadBlob(new Blob([new Uint8Array(bytes)], { type }), name);
}

/**
 * Downloads a chart's stored text unchanged as UTF-8, including unreadable and newer files.
 * A readable chart's file is named for its title, any other for its id.
 */
export function downloadChartFile({ meta, body }: ChartRecord): void {
  const readable = meta.status === 'ok';
  const type = readable ? 'application/json' : 'text/plain;charset=utf-8';
  const name = readable ? projectFileName(meta.title) : `${meta.id}.txt`;
  downloadBytes(new TextEncoder().encode(body), name, type);
}
