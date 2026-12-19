/** Real downloaded folders and HTTP hosts for the built embed's browser boundaries. */
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import {
  test as base,
  type Download,
  expect,
  type FrameLocator,
  type Locator,
  type Page,
} from '@playwright/test';
import { unzipSync } from 'fflate';
import { bytesOf, downloadOf } from './fixtures';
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

type EmbedFolder = Awaited<ReturnType<typeof downloadedEmbed>> & {
  drawing: Awaited<ReturnType<typeof drawingOf>>;
  viewBox: string;
  paperHeight: number;
  manifestURL: string;
};

/** One read-only download per worker; each test owns its hosts on atomically assigned ports. */
export const test = base.extend<{ serve: Serve }, { embedFolder: EmbedFolder }>({
  embedFolder: [async ({ browser }, use, info) => {
    const context = await browser.newContext({
      baseURL: info.project.use.baseURL,
      viewport: { width: 1280, height: 900 },
      deviceScaleFactor: 1,
    });
    try {
      const page = await context.newPage();
      const folder = await downloadedEmbed(page, join(info.project.outputDir, `embed-${info.workerIndex}`), true);
      await page.mouse.move(0, 0);
      const chart = embedChart(page, folder.alt);
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await expect.poll(() => chart.evaluate((svg) =>
        svg.getAnimations({ subtree: true }).every((animation) =>
          animation.playState === 'finished' || animation.playState === 'idle',
        ),
      )).toBe(true);
      let drawing = await drawingOf(chart);
      await expect.poll(async () => {
        await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
        const next = await drawingOf(chart);
        const settled = JSON.stringify(next) === JSON.stringify(drawing);
        drawing = next;
        return settled;
      }).toBe(true);
      const box = await paper(page).boundingBox();
      const viewBox = await chart.getAttribute('viewBox');
      if (!box || !viewBox) throw new Error('The editor chart has no dimensions.');
      await use({
        ...folder,
        drawing,
        viewBox,
        paperHeight: box.height,
        manifestURL: new URL('embed/files.json', page.url()).href,
      });
    } finally {
      await context.close();
    }
  }, { scope: 'worker' }],
  serve: async ({}, use) => {
    const servers: ReturnType<typeof createServer>[] = [];
    try {
      await use(async (files, directoryIndex = true) => {
        const server = createServer((request, response) => {
          const path = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
          const file = directoryIndex && path.endsWith('/') ? `${path}index.html` : path;
          const contents = files.get(file);
          response.writeHead(contents ? 200 : 404, {
            'Content-Type': contentTypes[extname(file)] ?? 'application/octet-stream',
          });
          response.end(contents ?? 'Not found');
        });
        await new Promise<void>((resolve, reject) => {
          server.once('error', reject);
          server.listen(0, '127.0.0.1', resolve);
        });
        servers.push(server);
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

/** Reads the actual zip from a successful browser download. */
export async function folderOf(download: Download) {
  expect(await download.failure()).toBeNull();
  const slug = download.suggestedFilename().replace(/\.zip$/, '');
  const files: Files = new Map();
  for (const [path, bytes] of Object.entries(unzipSync(await bytesOf(download)))) {
    if (!path.endsWith('/')) files.set(`/${path}`, Buffer.from(bytes));
  }
  return { files, slug };
}

/** Downloads through Publish and unzips the actual browser download, without rebuilding it. */
export async function downloadedEmbed(page: Page, directory: string, getTheData = false) {
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
  await openEditor(page);
  await setPreviewWidth(page, 768);
  await goToStep(page, 'Publish');
  await page.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  if (getTheData) {
    const embed = page.getByRole('group', { name: 'Embed', exact: true });
    await embed.getByText('Get the data', { exact: true }).click();
    await expect(embed.getByRole('switch', { name: 'Get the data', exact: true })).toBeChecked();
  }
  const chart = paper(page)
    .locator('svg')
    .filter({ has: page.getByRole('img', { name: /chart showing/ }) });
  await expect(chart).toBeVisible();
  const alt = await chart
    .getByRole('img', { name: /chart showing/ })
    .getAttribute('aria-label');
  if (!alt) throw new Error('Editor chart has no accessible name.');
  const text = await chart.locator('text').allTextContents();
  const snippet = await page.getByRole('region', { name: 'Embed code', exact: true }).innerText();
  const download = await downloadOf(page, () =>
    page.getByRole('button', { name: 'Download embed', exact: true }).click(),
  );
  await download.saveAs(`${directory}.zip`);
  const { files, slug } = await folderOf(download);
  const html = files.get(`/${slug}/index.html`)?.toString('utf8');
  if (!html) throw new Error('Downloaded folder has no index.html.');
  const title = await page.evaluate(
    (html) => new DOMParser().parseFromString(html, 'text/html').title,
    html,
  );
  if (!title) throw new Error('Downloaded page has no chart title.');
  return { files, slug, snippet, alt, text, title };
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

/**
 * The SVG of the accessible OpenChart drawing, rather than its fallback or the keyboard reader.
 * The name is on the drawing's artwork, a group inside the SVG.
 */
export function embedChart(scope: Page | FrameLocator, alt: string) {
  return scope.locator('svg').filter({ has: scope.getByRole('img', { name: alt, exact: true }) });
}

/** The filled SVG rectangle spanning the chart's viewBox. */
export async function chartBackground(chart: Locator) {
  return chart.evaluate((svg: SVGSVGElement) => {
    const [x, y, width, height] = (svg.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number);
    const rect = [...svg.querySelectorAll('rect')].find(
      (element) =>
        Number(element.getAttribute('x') ?? 0) === x &&
        Number(element.getAttribute('y') ?? 0) === y &&
        Number(element.getAttribute('width')) === width &&
        Number(element.getAttribute('height')) === height,
    );
    if (!rect) throw new Error('Chart has no background rectangle.');
    return getComputedStyle(rect).fill;
  });
}

/**
 * What a drawn chart shows, read from the live SVG: every text with its box relative to the
 * chart, fill and the loaded font file it draws with, and every mark's paint. Two documents drawing the same chart give equal drawings within a pixel.
 */
export async function drawingOf(chart: Locator) {
  return chart.evaluate((svg: SVGSVGElement) => {
    const origin = svg.getBoundingClientRect();
    const round = (value: number) => Math.round(value * 10) / 10;
    const unquote = (family: string) => family.trim().replace(/["']/g, '');
    const loaded = new Set(
      [...document.fonts]
        .filter(({ status }) => status === 'loaded')
        .map(({ family }) => unquote(family)),
    );
    const texts = [...svg.querySelectorAll('text')].map((text) => {
      const box = text.getBoundingClientRect();
      const style = getComputedStyle(text);
      return {
        text: text.textContent ?? '',
        x: round(box.x - origin.x),
        y: round(box.y - origin.y),
        width: round(box.width),
        fill: style.fill,
        font: style.fontFamily,
        // The first family in the stack backed by a loaded font file; null means a system font.
        face:
          style.fontFamily
            .split(',')
            .map(unquote)
            .find((family) => loaded.has(family)) ?? null,
      };
    });
    const marks = [...svg.querySelectorAll('path, rect, circle, line')].map((mark) => {
      const style = getComputedStyle(mark);
      return `${mark.tagName} ${style.fill} ${style.stroke}`;
    });
    return { texts, marks };
  });
}

/** Texts whose box moved or resized by more than the platform's tolerance, or whose content, fill or font stack differ. */
export function drift(
  expected: Awaited<ReturnType<typeof drawingOf>>['texts'],
  actual: Awaited<ReturnType<typeof drawingOf>>['texts'],
) {
  // The embed's plot is 0.65px narrower than the editor's on macOS and 6.5px wider on Linux
  // (tryopendata/openstudio#32): measured drift 0.7px and 3.5px. Tighten when #32 is fixed.
  const tolerance = process.platform === 'linux' ? 4 : 1;
  const moved = (a: number, b: number) => Math.abs(a - b) > tolerance;
  return expected.flatMap((want, index) => {
    const got = actual[index];
    if (
      got &&
      got.text === want.text &&
      got.fill === want.fill &&
      got.font === want.font &&
      !moved(got.x, want.x) &&
      !moved(got.y, want.y) &&
      !moved(got.width, want.width)
    )
      return [];
    return [{ index, want, got }];
  });
}
