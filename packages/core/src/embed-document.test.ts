import {
  type ChartSpec,
  type GeoMapSpec,
  generateAltText,
  type TableSpec,
} from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { filteredPublication, ratesTable } from '../test/fixtures/phase-3-projects';
import { EmbedRefusedError, embedDocument, readEmbedDocument } from './embed-document';
import { newProject } from './project';

const input = { runtime: 'runtime-hash', width: 640 };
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

const pointMap: GeoMapSpec = {
  type: 'map',
  geo: {
    features: { type: 'Topology', objects: {}, arcs: [] },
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
  ]).toEqual([{ ...off, getTheData: true }, { ...off, getTheData: true }, off]);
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

it('reads back the whole embed document', () => {
  const doc = embedDocument(newProject(chart), input);
  expect(readEmbedDocument(JSON.stringify(doc))).toEqual(doc);
});

it.each([
  [{ format: 'openchart-studio', version: 1 }, '"openchart-studio"'],
  [null, 'null'],
  [[], '[]'],
  ['openstudio-embed', '"openstudio-embed"'],
  [{ version: 1 }, 'undefined'],
])('names a wrong document format for %j', (value, received) => {
  expect(() => readEmbedDocument(JSON.stringify(value))).toThrow(
    new Error(`Wrong embed format: expected "openstudio-embed", received ${received}.`),
  );
});

it('rejects a newer document version with its reason', () => {
  expect(() =>
    readEmbedDocument(JSON.stringify({ format: 'openstudio-embed', version: 2 })),
  ).toThrow(new Error('Unsupported embed version: 2.'));
});

it('rejects malformed JSON with its reason and original cause', () => {
  expect(() => readEmbedDocument('{')).toThrow(new Error('Malformed embed JSON.'));
  try {
    readEmbedDocument('{');
  } catch (error) {
    expect(error).toHaveProperty('cause', expect.any(SyntaxError));
  }
});

it('rejects a malformed spec before the runtime tries to mount it', () => {
  const doc = embedDocument(newProject(chart), input);
  expect(() => readEmbedDocument(JSON.stringify({ ...doc, spec: {} }))).toThrow(
    new Error(
      'Invalid embed spec at "/mark": Spec error: spec must have a "mark" field for charts, a "layer" array for layered charts, or a "type" field for tables/graphs/sankey/tilemap/map/barlist/race',
    ),
  );
});

it.each([
  ['runtime', 12, 'a string'],
  ['title', null, 'a string'],
  ['alt', [], 'a string'],
  ['darkMode', 'dark', '"off", "auto" or "force"'],
  ['width', 0, 'a finite positive number'],
  ['width', -1, 'a finite positive number'],
  ['width', null, 'a finite positive number'],
  ['getTheData', 'yes', 'a boolean'],
])('names an invalid %s field and its required value', (field, value, expected) => {
  const doc = embedDocument(newProject(chart), input);
  expect(() => readEmbedDocument(JSON.stringify({ ...doc, [field]: value }))).toThrow(
    new Error(`Invalid embed field "${field}": expected ${expected}.`),
  );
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
