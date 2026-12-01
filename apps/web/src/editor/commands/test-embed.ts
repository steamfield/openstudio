/** Opens the same folder document with absolute runtime and blob asset URLs. */
import type { EmbedDocument } from '@openstudio/core/embed-document';
import type { StudioProject } from '@openstudio/core/project';
import { embedAssetURL, makeEmbedFolder } from './embed-download';

/** Owns downloads and local-preview assets for the lifetime of the open chart. */
export interface ChartExportSession {
  urls: Set<string>;
  readonly signal: AbortSignal;
}

/** An expected browser refusal, shown beside Test locally. */
export class TestEmbedBlockedError extends Error {
  constructor() {
    super('Your browser blocked the new tab. Allow pop-ups for this site, then try again.');
    this.name = 'TestEmbedBlockedError';
  }
}

/** Builds a local page through the folder API, with blob assets and a runtime-only script policy. @throws {Error} On failure or cancellation. */
async function buildTestPage(
  project: StudioProject,
  width: number,
  session: ChartExportSession,
  chart: EmbedDocument,
): Promise<string> {
  const runtimeBase = embedAssetURL('runtime/');
  const assetURL = (path: string, contents: string | Uint8Array) => {
    const type = path.endsWith('.csv')
      ? 'text/csv'
      : path.endsWith('.css')
        ? 'text/css'
        : path.endsWith('.woff2')
          ? 'font/woff2'
          : path.endsWith('.png')
            ? 'image/png'
            : 'text/html';
    const url = URL.createObjectURL(
      new Blob([typeof contents === 'string' ? contents : new Uint8Array(contents)], { type }),
    );
    session.urls.add(url);
    return url;
  };
  const folder = await makeEmbedFolder(project, width, session.signal, chart, {
    runtimeBase,
    assetURL,
    contentSecurityPolicy: `script-src ${runtimeBase}; object-src 'none'; base-uri 'none'; style-src * blob: data: 'unsafe-inline'; font-src * blob: data:; img-src * blob: data:`,
  });
  const page = folder.files.find(({ path }) => path.endsWith('/index.html'))?.contents;
  if (typeof page !== 'string') throw new Error('Missing index.html in the local embed.');
  session.signal.throwIfAborted();
  return assetURL('index.html', page);
}

/** Opens during the click, clears opener, and revokes the previous click's blobs when a new tab opens. @throws {Error} On refusal, failure, or cancellation. */
export async function openTestEmbed(
  project: StudioProject,
  width: number,
  session: ChartExportSession,
  chart: EmbedDocument,
): Promise<void> {
  session.signal.throwIfAborted();
  const tab = window.open('about:blank', '_blank');
  if (!tab) throw new TestEmbedBlockedError();
  tab.opener = null;
  for (const url of session.urls) URL.revokeObjectURL(url);
  session.urls.clear();
  try {
    tab.location.href = await buildTestPage(project, width, session, chart);
  } catch (error) {
    tab.close();
    for (const url of session.urls) URL.revokeObjectURL(url);
    session.urls.clear();
    throw error;
  }
}
