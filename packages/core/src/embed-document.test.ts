import {
  type ChartSpec,
  type GeoMapSpec,
  generateAltText,
  type TableSpec,
} from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { brokenFilterChart } from '../test/fixtures/broken-recipe';
import { filteredPublication, ratesTable } from '../test/fixtures/phase-3-projects';
import { monthlyRates, springSequence } from '../test/generate/sequence';
import { EmbedRefusedError, embedDocument, inspectPublication } from './embed-document';
import { ProjectFormatError } from './errors';
import { attachGeography } from './geography/attach';
import { type LoadedGeography, REGION_KEY_FIELD, UNATTACHED_TOPOLOGY } from './geography/types';
import {
  newProject,
  parseProject,
  prepareProject,
  type StudioProject,
  serializeProject,
} from './project';
import { readEmbedDocument } from './read-embed-document';

const input = { runtime: 'runtime-hash', width: 640 };
// Keep the imported channels and metadata that this test reads.
const chart: ChartSpec = {
  mark: 'line',
  chrome: { title: 'Rates', subtitle: 'All years' },
  data: [
    { Year: 2023, Rate: 2, Note: 'private' },
    { Year: 2025, Rate: 4, Note: 'private too' },
  ],
  fields: { Year: { type: 'number' }, Rate: { type: 'number', unit: '%' }, Note: { type: 'text' } },
  encoding: { x: { field: 'Year', type: 'ordinal' }, y: { field: 'Rate', type: 'quantitative' } },
};
const projected = {
  ...chart,
  data: [
    { Year: 2023, Rate: 2 },
    { Year: 2025, Rate: 4 },
  ],
  fields: { Year: { type: 'number' }, Rate: { type: 'number', unit: '%' } },
} satisfies ChartSpec;

it('ships the complete chart document with only published rows, metadata and automatic alt', () => {
  const project = newProject(chart);
  const before = structuredClone(project);
  const result = embedDocument(project, input);
  expect(result).toEqual({
    format: 'openstudio-embed',
    version: 1,
    ...input,
    title: 'Rates',
    alt: generateAltText(projected, projected.data),
    spec: projected,
    darkMode: 'off',
    getTheData: false,
  });
  expect(project).toEqual(before);
});

it('removes a withheld chart identity key without refusing the embed', () => {
  const project = filteredPublication();
  const spec = project.spec;
  if ('type' in spec) throw new Error('Expected a chart.');
  const { key, ...encoding } = spec.encoding;
  expect(embedDocument(project, input)).toEqual({
    format: 'openstudio-embed',
    version: 1,
    ...input,
    title: '',
    darkMode: 'off',
    getTheData: false,
    spec: {
      ...spec,
      fields: {},
      encoding,
      data: [
        { Year: '2023', Rate: 0.2 },
        { Year: '2025', Rate: 0.3 },
      ],
    },
    alt: generateAltText(spec, [
      { Year: '2023', Rate: 0.2 },
      { Year: '2025', Rate: 0.3 },
    ]),
  });
});

it('refuses an explicit policy that omits a drawn column and names that column', () => {
  const project = { ...newProject(chart), published: { columns: ['Year'] } };
  expect(() => embedDocument(project, input)).toThrow(new EmbedRefusedError('Rate'));
  expect(() => embedDocument(project, input)).toThrow(
    'The chart reads the Rate column, which is not published. Publish it, or publish the columns the chart reads.',
  );
  expect(
    embedDocument({ ...project, published: { columns: ['Year', 'Rate'] } }, input).spec,
  ).toEqual(projected);
});

const countriesTopology = {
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
} as const;

// Preserve the imported map geometry and channels without gallery defaults.
const pointMap: GeoMapSpec = {
  type: 'map',
  geo: {
    features: structuredClone(countriesTopology),
    objectKey: 'countries',
    idField: 'id',
  },
  data: [{ id: 'A', rate: 2, private: 'private' }],
  encoding: {
    key: { field: 'id', type: 'nominal' },
    color: { field: 'rate', type: 'quantitative' },
  },
  chrome: { title: 'Places', subtitle: 'Point locations' },
  fields: {
    id: { type: 'text' },
    rate: { type: 'number' },
    secretId: { type: 'text', role: 'identity' },
  },
  points: {
    data: [
      {
        lon: 1,
        lat: 2,
        value: 3,
        group: 'A',
        label: 'Place',
        priority: 4,
        info: 'Tooltip',
        year: 2025,
        secretId: 'private-id',
        private: 'private',
      },
    ],
    longitude: { field: 'lon', type: 'quantitative' },
    latitude: { field: 'lat', type: 'quantitative' },
    size: { field: 'value', type: 'quantitative' },
    color: { field: 'group', type: 'nominal' },
    text: { field: 'label', type: 'nominal' },
    textPriority: { field: 'priority', type: 'quantitative' },
    tooltip: [{ field: 'info', type: 'nominal' }],
    time: { field: 'year', type: 'ordinal' },
    key: { field: 'secretId', type: 'nominal' },
    opacity: 0.7,
  },
};

it('projects map point channels and preserves the independent point key', () => {
  const spec = structuredClone(pointMap);
  const before = structuredClone(spec);
  if (!spec.points) throw new Error('Expected points.');
  const doc = embedDocument(newProject(spec), input);
  expect(doc).toEqual({
    format: 'openstudio-embed',
    version: 1,
    ...input,
    title: 'Places',
    alt: 'Places. Point locations',
    darkMode: 'off',
    getTheData: false,
    spec: {
      ...spec,
      data: [{ id: 'A', rate: 2 }],
      fields: { id: { type: 'text' }, rate: { type: 'number' } },
      points: {
        ...spec.points,
        data: [
          {
            lon: 1,
            lat: 2,
            value: 3,
            group: 'A',
            label: 'Place',
            priority: 4,
            info: 'Tooltip',
            year: 2025,
            secretId: 'private-id',
          },
        ],
      },
    },
  });
  expect(readEmbedDocument(JSON.stringify(doc))).toEqual(doc);
  expect(spec).toEqual(before);
});

it('marks Get the data on and off without adding its extra columns to the chart', () => {
  const project = newProject(chart);
  const off = embedDocument(project, input);
  expect([
    embedDocument({ ...project, published: { columns: 'chart', getTheData: ['Note'] } }, input),
    embedDocument({ ...project, published: { columns: 'chart', getTheData: [] } }, input),
    embedDocument({ ...project, published: { columns: 'chart' } }, input),
  ]).toEqual([{ ...off, getTheData: true }, off, off]);
});

it('keeps every prepared year instead of a preview year', () => {
  const project = filteredPublication();
  expect(embedDocument(project, input).spec.data).toEqual([
    { Year: '2023', Rate: 0.2 },
    { Year: '2025', Rate: 0.3 },
  ]);
});

it('uses authored table alt before its title and subtitle and strips its withheld row key', () => {
  const spec: TableSpec = {
    ...ratesTable,
    chrome: { title: { text: 'Rates' }, subtitle: 'By year' },
    rowKey: 'Company',
    a11y: { description: 'Authored table alt' },
  };
  const { rowKey, ...rest } = spec;
  const expected = { ...rest, data: ratesTable.data.map(({ Year, Rate }) => ({ Year, Rate })) };
  expect(embedDocument(newProject(spec), input)).toEqual({
    format: 'openstudio-embed',
    version: 1,
    ...input,
    title: 'Rates',
    alt: 'Authored table alt',
    spec: expected,
    darkMode: 'off',
    getTheData: false,
  });
});

it('uses a table title and subtitle when no authored alt exists', () => {
  const spec: TableSpec = {
    ...ratesTable,
    chrome: { title: 'Rates', subtitle: { text: 'By year' } },
  };
  expect(embedDocument(newProject(spec), input)).toEqual({
    format: 'openstudio-embed',
    version: 1,
    ...input,
    title: 'Rates',
    alt: 'Rates. By year',
    spec: { ...spec, data: ratesTable.data.map(({ Year, Rate }) => ({ Year, Rate })) },
    darkMode: 'off',
    getTheData: false,
  });
});

it.each([
  'off',
  'auto',
  'force',
] as const)('carries authored chart alt and %s dark mode', (darkMode) => {
  const project = {
    ...newProject({ ...chart, a11y: { description: 'Authored chart alt' } }),
    theme: { darkMode },
  };
  expect(embedDocument(project, input)).toEqual({
    format: 'openstudio-embed',
    version: 1,
    ...input,
    title: 'Rates',
    alt: 'Authored chart alt',
    spec: { ...projected, a11y: { description: 'Authored chart alt' } },
    darkMode,
    getTheData: false,
  });
});

it.each([
  'text',
  'time',
  'callout',
  'pointIds',
] as const)('refuses a withheld point key needed by %s', (kind) => {
  if (!pointMap.points) throw new Error('Expected points.');
  const { text, textPriority, time, ...points } = pointMap.points;
  const spec: GeoMapSpec = {
    ...pointMap,
    points: {
      ...points,
      ...(kind === 'text' ? { text, textPriority } : {}),
      ...(kind === 'time' ? { time } : {}),
    },
    ...(kind === 'callout'
      ? { callouts: [{ id: 'note', text: 'Place', anchor: { kind: 'point', id: 'private-id' } }] }
      : {}),
    ...(kind === 'pointIds'
      ? {
          geo: {
            ...pointMap.geo,
            insets: [
              {
                id: 'inset',
                label: 'Place',
                featureIds: [],
                pointIds: ['private-id'],
                placement: 'bottom-left',
                width: 160,
              },
            ],
          },
        }
      : {}),
  };
  const project = { ...newProject(spec), published: { columns: ['id', 'rate'] } };
  expect(() => embedDocument(project, input)).toThrow(new EmbedRefusedError('secretId'));
});

it('drops an explicitly withheld point key when no point feature needs it', () => {
  if (!pointMap.points) throw new Error('Expected points.');
  const { text, textPriority, time, key, ...points } = pointMap.points;
  const project = newProject({ ...pointMap, points: { ...points, key } });
  const doc = embedDocument({ ...project, published: { columns: ['id', 'rate'] } }, input);
  expect(doc.spec).toEqual({
    ...pointMap,
    fields: { id: { type: 'text' }, rate: { type: 'number' } },
    data: [{ id: 'A', rate: 2 }],
    points: { ...points, data: [{ lon: 1, lat: 2, value: 3, group: 'A', info: 'Tooltip' }] },
  });
  expect(readEmbedDocument(JSON.stringify(doc))).toEqual(doc);
});

it('describes a map with styled title and subtitle as plain text', () => {
  // Preserve the imported map geometry and channels without gallery defaults.
  const spec: GeoMapSpec = {
    type: 'map',
    geo: pointMap.geo,
    data: [{ id: 'A', rate: 2 }],
    encoding: pointMap.encoding,
    chrome: {
      title: { text: 'Places' },
      subtitle: { text: 'Point locations', style: { fontWeight: 600 } },
    },
  };
  expect(embedDocument(newProject(spec), input)).toEqual({
    format: 'openstudio-embed',
    version: 1,
    ...input,
    title: 'Places',
    alt: 'Places. Point locations',
    spec,
    darkMode: 'off',
    getTheData: false,
  });
});

it('turns Get the data off when prepared rows no longer contain any offered column', () => {
  const project = newProject(chart);
  expect(
    embedDocument({ ...project, published: { columns: 'chart', getTheData: ['Note'] } }, input)
      .getTheData,
  ).toBe(true);
  const prepared = prepareProject(
    { ...project, published: { columns: 'chart', getTheData: ['Note'] } },
    [
      {
        id: 'summary',
        owner: 'data',
        kind: 'summarize',
        groupby: ['Year'],
        field: 'Rate',
        op: 'sum',
      },
    ],
  );
  const { getTheData, ...policy } = prepared.published ?? { columns: 'chart' };
  expect(embedDocument(prepared, input)).toEqual(
    embedDocument({ ...prepared, published: policy }, input),
  );
});

/** Two states as an enriched topology, the shape `loadGeography` hands to `attachGeography`. */
const twoStates: LoadedGeography = {
  id: 'us-states',
  name: 'US states',
  keyParts: 1,
  geo: {
    features: {
      type: 'Topology',
      objects: {
        states: {
          type: 'GeometryCollection',
          geometries: [
            { id: '06', name: 'California', codes: ['06', 'CA'] },
            { id: '48', name: 'Texas', codes: ['48', 'TX'] },
          ].map(({ id, name, codes }, index) => ({
            type: 'Polygon',
            id,
            properties: { name, codes, aliases: [] },
            arcs: [[index]],
          })),
        },
      },
      arcs: [
        [
          [0, 30],
          [1, 30],
          [1, 31],
          [0, 30],
        ],
        [
          [2, 30],
          [3, 30],
          [3, 31],
          [2, 30],
        ],
      ],
    },
    objectKey: 'states',
    projection: 'mercator',
  },
};

/** A State, Rate choropleth on bundled US states, as a saved file reads before its boundaries load. */
function unattachedStatesMap(): StudioProject {
  // Preserve the imported map geometry and channels without gallery defaults.
  const project = newProject({
    type: 'map',
    data: [
      { State: 'California', Rate: 5.4 },
      { State: 'Texas', Rate: 4.2 },
    ],
    geo: { features: structuredClone(UNATTACHED_TOPOLOGY) },
    encoding: {
      key: { field: REGION_KEY_FIELD, type: 'nominal' },
      color: { field: 'Rate', type: 'quantitative' },
    },
  } satisfies GeoMapSpec);
  const named: StudioProject = {
    ...project,
    sourceKey: undefined,
    geography: { source: { kind: 'bundled', id: 'us-states' }, match: { columns: ['State'] } },
  };
  return parseProject(serializeProject(prepareProject(named, named.recipe)));
}

it('refuses to embed a map whose boundaries are not attached', () => {
  const project = unattachedStatesMap();

  expect(() => embedDocument(project, input)).toThrow(ProjectFormatError);
  expect(() => embedDocument(project, input)).toThrow(
    new ProjectFormatError("The map hasn't loaded yet. Press Try again on the map, then export."),
  );
});

it('embeds the real boundaries and matched rows once the map is attached', () => {
  const result = embedDocument(attachGeography(unattachedStatesMap(), twoStates), input);
  const { geo, data } = result.spec as GeoMapSpec;
  const features = geo.features as { objects: Record<string, { geometries: unknown[] }> };

  expect(geo.features).toEqual(twoStates.geo.features);
  expect(Object.keys(features.objects)).toEqual(['states']);
  expect(features.objects.states?.geometries).toHaveLength(2);
  expect(data).toEqual([
    { State: 'California', Rate: 5.4, [REGION_KEY_FIELD]: '06' },
    { State: 'Texas', Rate: 4.2, [REGION_KEY_FIELD]: '48' },
  ]);
});

it('removes unreferenced sequence notes and refuses a point predicate on a withheld column', () => {
  const project = monthlyRates();
  const sequence = springSequence();
  sequence.annotations?.push({
    type: 'text',
    id: 'draft',
    text: 'Private draft',
    x: '2024-01-01',
    y: 42,
  });
  sequence.steps[0].spec.annotations?.push({ ref: 'draft', visible: false });
  const published = embedDocument({ ...project, sequence }, { runtime: 'test', width: 640 });
  expect(published.sequence).toEqual(springSequence());
  const point = sequence.annotations?.find((note) => note.id === 'low');
  if (!point || !('point' in point) || !('and' in point.point)) throw Error('Missing April note');
  point.point.and.push({ field: 'Secret', valid: false });
  expect(() => embedDocument({ ...project, sequence }, { runtime: 'test', width: 640 })).toThrow(
    EmbedRefusedError,
  );
});

it('refuses a project whose broken recipe left the previous rows in the spec', () => {
  expect(() => embedDocument(brokenFilterChart(), input)).toThrow(
    new ProjectFormatError(
      'Showing previous data. Filter needs Region. Repair the recipe before using these rows.',
    ),
  );
});

it('publication counts the independent point table separately from the map rows', () => {
  const { embed } = inspectPublication(newProject(pointMap));
  if (embed instanceof Error) throw embed;
  expect({ table: embed.table, points: embed.points }).toEqual({
    table: { columns: ['id', 'rate'], rows: 1 },
    points: {
      columns: ['lon', 'lat', 'value', 'group', 'label', 'priority', 'info', 'year', 'secretId'],
      rows: 1,
    },
  });
});
