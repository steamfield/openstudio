/** Reader behavior of the embed runtime for maps and symbol maps: regions, coordinates, labels and a map that cannot draw. */
import '@opendata-ai/openchart-vanilla/styles.css';
import { type EmbedDocument, embedDocument } from '@openstudio/core/embed-document';
import type { LoadedGeography } from '@openstudio/core/geography/types';
import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperations } from '@openstudio/core/operations/apply';
import type { OperationCall } from '@openstudio/core/operations/types';
import { readEmbedDocument } from '@openstudio/core/read-embed-document';
import { expect, onTestFinished, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { boot, heights, inline, places } from './runtime.test-support';

/** The two-region set `places` draws, as the editor loads a set for `chartType.choose`. */
const twoRegions: LoadedGeography = { name: 'Two regions', geo: places.geo, keyParts: 1 };

/**
 * The embedded spec of a symbol map made the way the editor makes one: `csv` pasted, Symbol map
 * chosen on `twoRegions`, then `published` as the published columns when given.
 */
function symbolMapEmbed(csv: string, published?: string[]): EmbedDocument['spec'] {
  let ids = 0;
  const calls: OperationCall[] = [
    { name: 'chartType.choose', input: { type: 'symbolMap', geography: 'us-states' } },
    ...(published
      ? [{ name: 'published.setColumns', input: { columns: published } } as const]
      : []),
  ];
  const result = applyOperations(newChartFromText(csv), calls, {
    now: () => 0,
    newId: () => `row-${++ids}`,
    geography: () => twoRegions,
  });
  if (!result.ok) throw new Error(result.message);
  return embedDocument(result.project, { runtime: 'test', width: 640 }).spec;
}

const PLACE_VISITS = 'Place,Visits\nAlpha,120\nBeta,80';

const CITY_VISITS = 'City,Lat,Lon,Visits\nAustin,5,5,120\nBoston,5,25,80';

/** The labels the drawn map gives its regions and symbols that match `names`, in document order. */
async function drawnLabels(names: RegExp) {
  await expect
    .element(page.getByLabelText('Map showing 2 regions with 2 point markers', { exact: true }))
    .toBeInTheDocument();
  return page
    .getByLabelText(names)
    .elements()
    .map((element) => element.getAttribute('aria-label'));
}

declare module 'vitest/browser' {
  interface BrowserCommands {
    setEmbedColorScheme(colorScheme: 'light' | 'dark'): Promise<void>;
  }
}

test('draws a symbol on each region of an embedded symbol map', async () => {
  const { fallback } = inline(symbolMapEmbed(PLACE_VISITS));
  await boot();
  expect(fallback.isConnected).toBe(false);
  await expect
    .element(page.getByLabelText('Map showing 2 regions with 2 point markers', { exact: true }))
    .toBeInTheDocument();
});

test('labels each symbol with its place name when the place column is published', async () => {
  inline(symbolMapEmbed(PLACE_VISITS, ['Place', 'Visits']));
  await boot();
  // The two regions first, then a symbol on each with the same name, and no symbol by index.
  expect(await drawnLabels(/^(?:Alpha|Beta|[01])$/)).toEqual(['Alpha', 'Beta', 'Alpha', 'Beta']);
});

test('draws a symbol at each row’s coordinates of an embedded symbol map', async () => {
  const { fallback } = inline(symbolMapEmbed(CITY_VISITS));
  await boot();
  expect(fallback.isConnected).toBe(false);
  await expect
    .element(page.getByLabelText('Map showing 2 regions with 2 point markers', { exact: true }))
    .toBeInTheDocument();
});

test('labels each coordinate symbol with its city when the city column is published', async () => {
  inline(symbolMapEmbed(CITY_VISITS, ['City', 'Lat', 'Lon', 'Visits']));
  await boot();
  expect(await drawnLabels(/^(?:Austin|Boston|[01])$/)).toEqual(['Austin', 'Boston']);
});

test('draws every map feature with its observation label', async () => {
  const { host, fallback } = inline(places);
  const messages = heights();
  await boot();
  expect(fallback.isConnected).toBe(false);
  expect(
    page
      .getByLabelText(/: (?:[0-9]|No data)/)
      .elements()
      .map((el) => el.getAttribute('aria-label')),
  ).toEqual(['Alpha: 2', 'Beta: 4']);
  expect(host.querySelector('svg')?.getBoundingClientRect().width).toBe(640);
  expect(host.getBoundingClientRect().height).toBeGreaterThan(0);
  await expect
    .poll(() => messages.at(-1))
    .toEqual({ type: 'openstudio:height', height: Math.ceil(host.getBoundingClientRect().height) });
});

test('keeps the fallback and posts its height when a valid map document cannot draw', async () => {
  const { host, script, fallback } = inline({
    ...places,
    geo: {
      features: {
        type: 'Topology',
        objects: {
          countries: {
            type: 'GeometryCollection',
            geometries: [{ type: 'Polygon', id: 'A', arcs: [[0]] }],
          },
        },
        arcs: [
          [
            [0, 0],
            [1, 0],
            [0, 1],
            [0, 0],
          ],
        ],
      },
      objectKey: 'missing',
    },
  });
  const parsed = readEmbedDocument(script.textContent ?? '');
  expect(parsed.spec).toEqual(JSON.parse(script.textContent ?? '').spec);
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => log.mockRestore());
  const messages = heights();
  await boot();
  expect([...host.childNodes]).toEqual([fallback]);
  expect(log.mock.calls).toEqual([['OpenStudio embed:', expect.any(Error)]]);
  await expect.poll(() => messages.at(-1)).toEqual({ type: 'openstudio:height', height: 397 });
});
