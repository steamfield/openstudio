/**
 * The embed runtime on each kind of map (a choropleth, a symbol map placed by coordinates and a
 * symbol map on regions): it draws the map from an embed document in place of the fallback image,
 * and the data a reader downloads from the embed has the columns the author chose to ship and never
 * the internal `Region id` or row identity. The documents come from core's own operations on a
 * two-region set, the way the editor builds them and the way `runtime.browser.test.ts` does.
 */
import '@opendata-ai/openchart-vanilla/styles.css';
import { exportCSV } from '@opendata-ai/openchart-vanilla';
import { type EmbedDocument, embedDocument } from '@openstudio/core/embed-document';
import type { LoadedGeography } from '@openstudio/core/geography/types';
import { newChartFromText } from '@openstudio/core/new-chart';
import { applyOperations } from '@openstudio/core/operations/apply';
import type { OperationCall } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { shippedData } from '@openstudio/core/shipped-data';
import { expect, onTestFinished, test } from 'vitest';
import { page } from 'vitest/browser';
import { startEmbed } from './runtime';

/** Two squares, Alpha and Beta, named as `enrich` names a bundled set's features. */
const twoRegions: LoadedGeography = {
  name: 'Two regions',
  keyParts: 1,
  geo: {
    objectKey: 'places',
    features: {
      type: 'Topology',
      objects: {
        places: {
          type: 'GeometryCollection',
          geometries: [
            { type: 'Polygon', id: 'A', properties: { name: 'Alpha' }, arcs: [[0]] },
            { type: 'Polygon', id: 'B', properties: { name: 'Beta' }, arcs: [[1]] },
          ],
        },
      },
      arcs: [
        [
          [0, 0],
          [0, 10],
          [10, 10],
          [10, 0],
          [0, 0],
        ],
        [
          [20, 0],
          [20, 10],
          [30, 10],
          [30, 0],
          [20, 0],
        ],
      ],
    },
  },
};

/** One kind of map: the table pasted, how it is chosen, the columns shipped and what is drawn. */
interface MapKind {
  name: string;
  csv: string;
  type: 'choropleth' | 'symbolMap';
  columns: string[];
  regions: number;
  symbols: number;
}

const KINDS: MapKind[] = [
  {
    name: 'choropleth',
    csv: 'Place,Rate\nAlpha,2\nBeta,4',
    type: 'choropleth',
    columns: ['Place', 'Rate'],
    regions: 2,
    symbols: 0,
  },
  {
    name: 'symbol map by coordinates',
    csv: 'City,Lat,Lon,Visits\nAustin,5,5,120\nBoston,5,25,80',
    type: 'symbolMap',
    columns: ['City', 'Lat', 'Lon', 'Visits'],
    regions: 2,
    symbols: 2,
  },
  {
    name: 'symbol map on regions',
    csv: 'Place,Visits\nAlpha,120\nBeta,80',
    type: 'symbolMap',
    columns: ['Place', 'Visits'],
    regions: 2,
    symbols: 2,
  },
];

/** The project the editor holds after `kind`'s table is pasted, the map chosen and its columns shipped. */
function projectOf(kind: MapKind): StudioProject {
  let ids = 0;
  const calls: OperationCall[] = [
    { name: 'chartType.choose', input: { type: kind.type, geography: 'us-states' } },
    { name: 'published.setGetTheData', input: { columns: kind.columns } },
  ];
  const result = applyOperations(newChartFromText(kind.csv), calls, {
    now: () => 0,
    newId: () => `row-${++ids}`,
    geography: () => twoRegions,
  });
  if (!result.ok) throw new Error(result.message);
  return result.project;
}

/** An embed page for `project` with a fallback image to replace, as the downloaded folder has. */
function inline(project: StudioProject) {
  const host = document.createElement('div');
  host.id = 'openstudio-embed';
  host.style.width = '640px';
  const fallback = document.createElement('img');
  fallback.alt = 'The map fallback';
  fallback.width = 640;
  fallback.height = 397;
  fallback.style.display = 'block';
  host.append(fallback);
  const script = document.createElement('script');
  script.id = 'openstudio-chart';
  script.type = 'application/json';
  const { spec } = embedDocument(project, { runtime: 'test', width: 640 });
  const chart: EmbedDocument = {
    format: 'openstudio-embed',
    version: 1,
    runtime: 'test',
    title: 'Map',
    alt: fallback.alt,
    spec: { ...spec, animation: false },
    darkMode: 'off',
    width: 640,
    getTheData: true,
  };
  script.textContent = JSON.stringify(chart);
  document.body.append(host, script);
  onTestFinished(() => {
    host.remove();
    script.remove();
  });
  return { host, fallback, script };
}

for (const kind of KINDS) {
  test(`the embed draws a ${kind.name} from its document in place of the fallback`, async () => {
    const { host, fallback } = inline(projectOf(kind));
    const stop = await startEmbed();
    onTestFinished(stop);
    expect(fallback.isConnected).toBe(false);
    expect(host.querySelectorAll('path.oc-map-feature')).toHaveLength(kind.regions);
    expect(host.querySelectorAll('circle.oc-map-point')).toHaveLength(kind.symbols);
    expect(host.querySelector('svg')?.getBoundingClientRect().width).toBe(640);
  });

  test(`the data a ${kind.name} embed offers is the shipped columns of every row and no internal column`, async () => {
    const project = projectOf(kind);
    const { getTheData: shipped, offerableColumns } = shippedData(project);
    expect(offerableColumns).toEqual(kind.columns);
    expect(shipped?.columns).toEqual(kind.columns);
    const csv = exportCSV(shipped?.rows ?? []);
    expect(csv).toBe(kind.csv);
    expect(csv).not.toContain('Region id');
    expect(csv).not.toContain('_rowId');

    inline(project);
    const stop = await startEmbed();
    onTestFinished(stop);
    const link = page.getByRole('link', { name: 'Get the data' });
    await expect.element(link).toBeVisible();
    expect(
      link
        .elements()
        .map((element) => [element.getAttribute('href'), element.getAttribute('download')]),
    ).toEqual([['data.csv', 'data.csv']]);
  });
}
