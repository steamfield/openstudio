/** Opens the same folder document with absolute runtime and blob asset URLs. */
import type { EmbedDocument } from '@openstudio/core/embed-document';
import type { StudioProject } from '@openstudio/core/project';
import type { ThemeStore } from '@openstudio/library/theme-types';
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
  themes: ThemeStore,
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
  const folder = await makeEmbedFolder(project, width, session.signal, chart, themes, {
    runtimeBase,
    assetURL,
    contentSecurityPolicy: `script-src ${runtimeBase}; object-src 'none'; base-uri 'none'; style-src * blob: data: 'unsafe-inline'; font-src * blob: data:; img-src * blob: data:`,
  });
  const page = folder.files.find(({ path }) => path.endsWith('/index.html'))?.contents;
  if (typeof page !== 'string') throw new Error('Missing index.html in the local embed.');
  session.signal.throwIfAborted();
  return assetURL('index.html', page);
}

/** Opens during the click and owns each tab's blobs until that tab or the chart closes. @throws {Error} On refusal, failure, or cancellation. */
export async function openTestEmbed(
  project: StudioProject,
  width: number,
  session: ChartExportSession,
  chart: EmbedDocument,
  themes: ThemeStore,
): Promise<void> {
  session.signal.throwIfAborted();
  const tab = window.open('about:blank', '_blank');
  if (!tab) throw new TestEmbedBlockedError();
  tab.opener = null;
  const tabSession: ChartExportSession = { urls: new Set(), signal: session.signal };
  let timer: ReturnType<typeof setInterval> | undefined;
  const release = () => {
    clearInterval(timer);
    session.signal.removeEventListener('abort', release);
    for (const url of tabSession.urls) {
      URL.revokeObjectURL(url);
      session.urls.delete(url);
    }
    tabSession.urls.clear();
  };
  session.signal.addEventListener('abort', release, { once: true });
  try {
    tab.location.href = await buildTestPage(project, width, tabSession, chart, themes);
    for (const url of tabSession.urls) session.urls.add(url);
    timer = setInterval(() => {
      if (tab.closed) release();
    }, 1000);
    if (tab.closed || session.signal.aborted) release();
  } catch (error) {
    tab.close();
    release();
    throw error;
  }
}
