/** Real downloaded folders and HTTP hosts for the built embed's browser boundaries. */
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { test as base, expect, type FrameLocator, type Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { downloadOf } from './fixtures';
import { goToStep, openEditor, paper, setPreviewWidth } from './shell';

const contentTypes: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
};

type Files = Map<string, Buffer>;
type Serve = (files: Files, directoryIndex?: boolean) => Promise<string>;

/** Each test owns its servers; listen(0) asks the OS to search for a free port atomically. */
export const test = base.extend<{ serve: Serve }>({
  serve: async ({}, use) => {
    const servers: ReturnType<typeof createServer>[] = [];
    try {
      await use(async (files, directoryIndex = true) => {
        const server = createServer((request, response) => {
          const path = new URL(request.url ?? '/', 'http://localhost').pathname;
          const file = directoryIndex && path.endsWith('/') ? `${path}index.html` : path;
          const contents = files.get(file);
          response.writeHead(contents ? 200 : 404, {
            'Content-Type': contentTypes[extname(file)] ?? 'application/octet-stream',
          });
          response.end(contents ?? 'Not found');
        });
        servers.push(server);
        await new Promise<void>((resolve, reject) => {
          server.once('error', reject);
          server.listen(0, '127.0.0.1', resolve);
        });
        const address = server.address();
        if (!address || typeof address === 'string') throw new Error('No HTTP port assigned.');
        return `http://127.0.0.1:${address.port}`;
      });
    } finally {
      await Promise.all(
        servers.map(
          (server) =>
            new Promise<void>((resolve, reject) => {
              server.close((error) => (error ? reject(error) : resolve()));
              server.closeAllConnections();
            }),
        ),
      );
    }
  },
});

/** Downloads through Publish and unzips the actual browser download, without rebuilding it. */
export async function downloadedEmbed(page: Page, directory: string) {
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
  await openEditor(page);
  await setPreviewWidth(page, 768);
  await goToStep(page, 'Publish');
  const chart = paper(page)
    .getByRole('img', { name: /chart showing/ })
    .and(page.locator('svg'));
  await expect(chart).toBeVisible();
  const alt = await chart.getAttribute('aria-label');
  if (!alt) throw new Error('Editor chart has no accessible name.');
  const text = await chart.locator('text').allTextContents();
  const snippet = await page.getByRole('region', { name: 'Embed code', exact: true }).innerText();
  const download = await downloadOf(page, () =>
    page.getByRole('button', { name: 'Download embed', exact: true }).click(),
  );
  expect(await download.failure()).toBeNull();
  const slug = download.suggestedFilename().replace(/\.zip$/, '');
  const zip = `${directory}.zip`;
  await download.saveAs(zip);
  const files: Files = new Map();
  for (const [path, bytes] of Object.entries(unzipSync(await readFile(zip)))) {
    if (!path.endsWith('/')) files.set(`/${path}`, Buffer.from(bytes));
  }
  return { files, slug, snippet, alt, text };
}

/** Uploads beneath a host path, preserving every downloaded file's relative address. */
export function underPath(files: Files, prefix: string): Files {
  return new Map([...files].map(([path, bytes]) => [`${prefix}${path}`, bytes]));
}

/** A reader's article uses the editor's actual Responsive snippet on a second origin. */
export function hostPage(snippet: string, site: string): Files {
  return new Map([
    [
      '/index.html',
      Buffer.from(`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Article with an OpenStudio chart</title><style>body{margin:0}main{width:768px;max-width:100%}</style>
<main aria-label="Article chart">${snippet.replaceAll('https://YOUR-SITE', site)}</main></html>`),
    ],
  ]);
}

/** The accessible OpenChart drawing, rather than its fallback or the keyboard reader. */
export function embedChart(scope: Page | FrameLocator, alt: string) {
  return scope.getByRole('img', { name: alt, exact: true }).and(scope.locator('svg'));
}

/** Compares the entire two PNGs, allowing small channel differences at anti-aliased edges. */
export async function pixelDifference(page: Page, expected: Buffer, actual: Buffer) {
  return page.evaluate(
    async ([before, after]) => {
      async function pixels(base64: string) {
        const image = new Image();
        image.src = `data:image/png;base64,${base64}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('No 2D screenshot decoder.');
        context.drawImage(image, 0, 0);
        return {
          width: image.width,
          height: image.height,
          rgba: context.getImageData(0, 0, image.width, image.height).data,
        };
      }
      const [a, b] = await Promise.all([pixels(before), pixels(after)]);
      if (a.width !== b.width || a.height !== b.height)
        return { expected: [a.width, a.height], actual: [b.width, b.height], ratio: 1 };
      let different = 0;
      for (let i = 0; i < a.rgba.length; i += 4) {
        const r = a.rgba[i] - b.rgba[i];
        const g = a.rgba[i + 1] - b.rgba[i + 1];
        const blue = a.rgba[i + 2] - b.rgba[i + 2];
        // Pixelmatch's YIQ color distance and Playwright's default 0.2 threshold.
        const y = r * 0.29889531 + g * 0.58662247 + blue * 0.11448223;
        const chromaI = r * 0.59597799 - g * 0.2741761 - blue * 0.32180189;
        const chromaQ = r * 0.21147017 - g * 0.52261711 + blue * 0.31114694;
        if (0.5053 * y ** 2 + 0.299 * chromaI ** 2 + 0.1957 * chromaQ ** 2 > 35215 * 0.2 ** 2)
          different++;
      }
      return {
        expected: [a.width, a.height],
        actual: [b.width, b.height],
        ratio: different / (a.width * a.height),
      };
    },
    [expected.toString('base64'), actual.toString('base64')],
  );
}
