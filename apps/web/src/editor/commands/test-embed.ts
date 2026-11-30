/** Opens the same folder document with absolute runtime and blob asset URLs. */
import type { StudioProject } from '@openstudio/core/project';
import { embedAssetURL, makeEmbedFolder } from './embed-download';

/** Blob ownership lasts until the editor leaves this chart, including pending renders. */
export interface TestEmbedSession {
  urls: Set<string>;
  signal: AbortSignal;
}

/** An expected browser refusal, shown beside Test locally. */
export class TestEmbedBlockedError extends Error {
  constructor() {
    super('Your browser blocked the new tab. Allow pop-ups for this site, then try again.');
    this.name = 'TestEmbedBlockedError';
  }
}

/** Opens synchronously to preserve the user's activation, then fills the new tab. */
export async function openTestEmbed(
  project: StudioProject,
  width: number,
  session: TestEmbedSession = { urls: new Set(), signal: new AbortController().signal },
): Promise<void> {
  const tab = window.open('about:blank', '_blank');
  if (!tab) throw new TestEmbedBlockedError();
  tab.opener = null;
  const created: string[] = [];
  const url = (contents: string | Uint8Array, type: string) => {
    const value = URL.createObjectURL(
      new Blob([typeof contents === 'string' ? contents : new Uint8Array(contents)], { type }),
    );
    created.push(value);
    session.urls.add(value);
    return value;
  };
  try {
    const folder = await makeEmbedFolder(project, width, session.signal, embedAssetURL('runtime/'));
    const files = new Map(
      folder.files.map(({ path, contents }) => [path.slice(path.indexOf('/') + 1), contents]),
    );
    const read = (path: string) => {
      const contents = files.get(path);
      if (contents === undefined) throw new Error(`Missing ${path} in the local embed.`);
      return contents;
    };
    const text = (path: string) => {
      const contents = read(path);
      return typeof contents === 'string' ? contents : new TextDecoder().decode(contents);
    };
    let fonts = text('fonts/fonts.css');
    for (const [path, contents] of files) {
      if (path.startsWith('fonts/') && path.endsWith('.woff2'))
        fonts = fonts.replace(path.slice('fonts/'.length), url(contents, 'font/woff2'));
    }
    const page = text('index.html')
      .replace('href="fonts/fonts.css"', `href="${url(fonts, 'text/css')}"`)
      .replace(
        `href="${embedAssetURL('runtime/openchart.css')}"`,
        `href="${url(read('runtime/openchart.css'), 'text/css')}"`,
      )
      .replace('src="fallback.png"', `src="${url(read('fallback.png'), 'image/png')}"`);
    session.signal.throwIfAborted();
    tab.location.href = url(page, 'text/html');
  } catch (error) {
    tab.close();
    for (const value of created) {
      URL.revokeObjectURL(value);
      session.urls.delete(value);
    }
    throw error;
  }
}
