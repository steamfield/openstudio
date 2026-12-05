// @vitest-environment node
/**
 * The publish section's downloads, read the way a reader gets them: through the
 * /downloads/ endpoint the build writes to dist. Each file must be the bytes
 * studio-export made, named as the editor names them, and be the real thing:
 * an SVG of the chart, a PNG of the stated size, and the CSV of every shipped
 * row and column.
 */
import { Window } from 'happy-dom';
import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import { EMBED_FILES, PUBLISH_SAMPLE } from '../landing/publish';
import { GET, getStaticPaths } from '../pages/downloads/[file]';
import { sampleProject } from './studio-demo';
import {
  builtInThemeInput,
  DOWNLOAD_WIDTH,
  type DownloadFile,
  embedFolderEntries,
  PNG_SCALE,
  previewWidths,
  publishDownloads,
  UnknownThemeError,
} from './studio-export';

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

/** What the endpoint serves at each path: its content type and bytes. */
async function served(): Promise<Record<string, { type: string | null; bytes: Uint8Array }>> {
  const paths = await getStaticPaths();
  const entries = await Promise.all(
    paths.map(async ({ params, props }) => {
      // The route reads only its props; the rest of the context is Astro's.
      const response = await GET({ params, props } as unknown as Parameters<typeof GET>[0]);
      return [
        params.file,
        {
          type: response.headers.get('Content-Type'),
          bytes: new Uint8Array(await response.arrayBuffer()),
        },
      ] as const;
    }),
  );
  return Object.fromEntries(entries);
}

/** Width and height from a PNG's IHDR chunk. */
function pngSize(bytes: Uint8Array): { width: number; height: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

let files: DownloadFile[];

beforeAll(async () => {
  files = await publishDownloads(sampleProject(PUBLISH_SAMPLE));
});

const file = (format: DownloadFile['format']) => {
  const found = files.find((candidate) => candidate.format === format);
  if (!found) throw new Error(`publishDownloads made no ${format} file.`);
  return found;
};

describe('the publish downloads', () => {
  it('serves exactly the files studio-export made, under the editor’s file names', async () => {
    expect(await served()).toEqual({
      'longer-lives-persistent-gaps.png': { type: 'image/png', bytes: file('png').bytes },
      'longer-lives-persistent-gaps.svg': { type: 'image/svg+xml', bytes: file('svg').bytes },
      'longer-lives-persistent-gaps.csv': {
        type: 'text/csv; charset=utf-8',
        bytes: file('csv').bytes,
      },
    });
  });

  it('makes an SVG of the chart, titled and drawn at the download width', () => {
    const text = new TextDecoder().decode(file('svg').bytes);
    expect(text.startsWith('<svg')).toBe(true);
    const { document } = new Window();
    document.body.innerHTML = text;
    const chart = document.querySelector('[role="img"]')?.closest('svg');
    expect(chart?.getAttribute('viewBox')?.split(' ').slice(0, 3)).toEqual([
      '0',
      '0',
      String(DOWNLOAD_WIDTH),
    ]);
    const texts = [...(chart?.querySelectorAll('text') ?? [])].map((node) => node.textContent);
    expect(texts).toContain('Longer lives, persistent gaps');
  });

  it('makes a PNG of that SVG at twice its size', () => {
    const { bytes } = file('png');
    expect([...bytes.subarray(0, 8)]).toEqual(PNG_SIGNATURE);
    const svgHeight = Number(
      /viewBox="0 0 [\d.]+ ([\d.]+)"/.exec(new TextDecoder().decode(file('svg').bytes))?.[1],
    );
    expect(pngSize(bytes)).toEqual({
      width: DOWNLOAD_WIDTH * PNG_SCALE,
      height: Math.ceil(svgHeight * PNG_SCALE),
    });
  });

  it('draws the title into the PNG, in ink on the white page', async () => {
    const svg = new TextDecoder().decode(file('svg').bytes);
    const { document } = new Window();
    document.body.innerHTML = svg;
    const title = [...document.querySelectorAll('text')].find(
      (node) => node.textContent === 'Longer lives, persistent gaps',
    );
    const x = Number(title?.getAttribute('x'));
    const baseline = Number(title?.getAttribute('y'));
    const size = Number.parseFloat(title?.getAttribute('font-size') ?? '');
    expect([x, baseline, size].every(Number.isFinite)).toBe(true);
    const { data, info } = await sharp(file('png').bytes)
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    // Count dark pixels in the title's line box, scaled to the PNG.
    const box = {
      left: Math.round(x * PNG_SCALE),
      right: Math.round((x + 200) * PNG_SCALE),
      top: Math.round((baseline - size) * PNG_SCALE),
      bottom: Math.round(baseline * PNG_SCALE),
    };
    let ink = 0;
    for (let row = box.top; row < box.bottom; row++) {
      for (let col = box.left; col < box.right; col++) {
        const at = (row * info.width + col) * info.channels;
        if ((data[at] ?? 255) + (data[at + 1] ?? 255) + (data[at + 2] ?? 255) < 3 * 128) ink++;
      }
    }
    const area = (box.right - box.left) * (box.bottom - box.top);
    expect(ink / area).toBeGreaterThan(0.05);
  });

  it('makes a CSV of every row and column the chart ships', () => {
    expect(new TextDecoder().decode(file('csv').bytes)).toBe(
      [
        'country,y2000,y2023',
        'Japan,81.1,84.7',
        'South Korea,76,84.3',
        'USA,76.7,79.3',
        'China,71.6,78.6',
        'Brazil,70.1,75.8',
        'Russia,65.5,73',
        'India,62.7,72',
        'Nigeria,46.5,54.6',
      ].join('\n'),
    );
  });
});

describe('core data for the sections', () => {
  it('offers the Phone, Tablet and Desktop widths from core’s size presets', () => {
    expect(previewWidths()).toEqual([
      { id: 'phone', label: 'Phone', width: 320 },
      { id: 'tablet', label: 'Tablet', width: 768 },
      { id: 'desktop', label: 'Desktop', width: 1280 },
    ]);
  });

  it('lists the files core puts at the top of an embed folder', () => {
    expect(EMBED_FILES.map((entry) => entry.path)).toEqual(
      embedFolderEntries(sampleProject(PUBLISH_SAMPLE)),
    );
  });

  it('refuses a built-in theme core does not have, naming it', () => {
    expect(() => builtInThemeInput('newsprint')).toThrow(
      new UnknownThemeError(
        'src/landing/themes.ts names the built-in theme "newsprint", which OpenStudio does not have.',
      ),
    );
  });
});
