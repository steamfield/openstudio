/**
 * Every key a project or a spec can save has a part's name. The keys come from OpenChart's own
 * schema and from the project's type, so a new one fails here until somebody decides what an
 * author would call it.
 */
import schema from '@opendata-ai/openchart-core/schema/vizspec.schema.json';
import { expect, it } from 'vitest';
import { changedParts } from '../changed-parts';
import type { StudioProject } from '../project';
import { BARS, REGIONS, STATE_TABLE } from './operations.test-support';

type Definition = { properties?: Record<string, unknown> };

/** The keys a definition in OpenChart's schema allows. */
function schemaKeys(name: string): string[] {
  const definition = (schema.definitions as Record<string, Definition | undefined>)[name];
  const keys = Object.keys(definition?.properties ?? {});
  if (!keys.length) throw new Error(`OpenChart's schema has no keys for ${name}.`);
  return keys;
}

/** The same keys without `type`, which says which kind of spec it is. */
function settingKeys(name: string): string[] {
  return schemaKeys(name).filter((key) => key !== 'type');
}

/** A value no chart has, for keys whose value is only compared. */
const UNSEEN = 'a value no chart has';

/** Values for the keys whose own keys are read. */
const READABLE: Record<string, unknown> = {
  annotations: [{ id: 'n1', type: 'text', x: 'Texas', y: 1, text: 'Peak' }],
  callouts: [{ id: 'n1', text: 'Peak' }],
  chrome: { title: 'New title' },
  a11y: { description: 'New alt text' },
  mark: { type: 'arc' },
  overrides: { compact: { height: 200 } },
  transform: [{ filter: { field: 'Rate', gt: 1 } }],
  theme: { colors: { categorical: ['#123456'] } },
  data: [],
  geo: { features: {}, zoom: true },
  points: { data: [], shape: 'square' },
  lines: { data: [], width: 4 },
  encoding: { x: { field: 'Goal', type: 'quantitative' } },
};

/** The parts named when each key alone is set to something else, grouped by those parts. */
function partsByKey(
  keys: readonly string[],
  changed: (key: string, value: unknown) => [StudioProject, StudioProject],
): Record<string, string[]> {
  const byPart: Record<string, string[]> = {};
  for (const key of keys) {
    const parts = changedParts(...changed(key, READABLE[key] ?? UNSEEN)).join(' + ') || 'nothing';
    byPart[parts] = [...(byPart[parts] ?? []), key].sort();
  }
  return byPart;
}

function withSpecKey(project: StudioProject) {
  return (key: string, value: unknown): [StudioProject, StudioProject] => [
    project,
    { ...project, spec: { ...project.spec, [key]: value } } as StudioProject,
  ];
}

/** Bars whose `parent` object has one key set to something else. */
function withNestedKey(parent: string, base: object = {}) {
  return (key: string, value: unknown): [StudioProject, StudioProject] => {
    const holding = (held: object) =>
      ({ ...BARS, spec: { ...BARS.spec, [parent]: held } }) as unknown as StudioProject;
    return [holding(base), holding({ ...base, [key]: value })];
  };
}

it('names every key of a project', () => {
  const saved = {
    format: UNSEEN,
    version: 5,
    writtenBy: '99.0.0',
    spec: { ...BARS.spec, chrome: { title: 'New title' } },
    chartType: 'pie',
    source: [],
    sourceKey: 'Goal',
    sourceFields: { Goal: { type: 'text' } },
    sourceReading: { headerRow: false },
    linkedSource: { url: UNSEEN },
    dataOrigin: { kind: 'opendata', sql: UNSEEN },
    tables: { extra: [] },
    sourceColumns: [{ key: 'Goal', label: 'Goal' }],
    refineSettings: { format: { field: 'Goal', value: '.1f' } },
    tableSettings: { axisTitles: { Goal: 'Target' } },
    recipe: [{ id: 's', owner: 'data', kind: 'sort', by: [] }],
    columns: { Goal: { hidden: true } },
    published: { columns: ['Goal'] },
    theme: { darkMode: 'force' },
    geography: { source: { kind: 'bundled', id: 'us-states' } },
    sequence: { steps: [] },
    story: [{ step: 1 }],
    socialLayouts: [{ target: UNSEEN }],
  } satisfies Record<keyof Required<StudioProject>, unknown>;
  const byPart: Record<string, string[]> = {};
  for (const [key, value] of Object.entries(saved)) {
    const changed = { ...BARS, [key]: value } as unknown as StudioProject;
    const parts = changedParts(BARS, changed).join(' + ') || 'nothing';
    byPart[parts] = [...(byPart[parts] ?? []), key];
  }
  expect(byPart).toEqual({
    // A chart keeps its table's columns, which say nothing until it is a table again.
    nothing: ['format', 'version', 'writtenBy', 'sourceColumns', 'refineSettings', 'tableSettings'],
    title: ['spec'],
    type: ['chartType'],
    data: [
      'source',
      'sourceKey',
      'sourceFields',
      'sourceReading',
      'linkedSource',
      'dataOrigin',
      'tables',
      'columns',
    ],
    recipe: ['recipe'],
    publish: ['published'],
    theme: ['theme'],
    map: ['geography'],
    sequence: ['sequence', 'story'],
    social: ['socialLayouts'],
  });
});

it('names every key of a chart spec, and lists the ones that have no better name than other', () => {
  expect(partsByKey(schemaKeys('ChartSpecBase'), withSpecKey(BARS))).toEqual({
    // The rows and their fields follow from the source and the recipe.
    nothing: ['data', 'fields'],
    title: ['chrome', 'title'],
    subtitle: ['subtitle'],
    alt: ['a11y', 'description'],
    type: ['mark'],
    columns: ['encoding'],
    recipe: ['transform'],
    legend: ['hiddenSeries', 'legend'],
    labels: ['crosshair', 'endpointLabels', 'labels'],
    'note:n1': ['annotations'],
    size: ['chromeLayout', 'frame', 'height', 'overrides', 'responsive', 'width'],
    motion: ['animation', 'playback'],
    theme: ['locale', 'theme', 'watermark'],
    other: [
      '$schema',
      'display',
      'metrics',
      'resolve',
      'seriesSearch',
      'seriesStyles',
      'youDrawIt',
      'zIndex',
    ],
  });
});

it('names every key of a table spec', () => {
  expect(partsByKey(settingKeys('TableSpec'), withSpecKey(STATE_TABLE))).toEqual({
    nothing: ['data', 'fields', 'rowKey'],
    title: ['chrome'],
    alt: ['a11y'],
    size: ['responsive'],
    motion: ['animation'],
    theme: ['locale', 'theme', 'watermark'],
    table: [
      'columns',
      'density',
      'mobileLayout',
      'pagination',
      'search',
      'sort',
      'stickyFirstColumn',
      'striped',
      'totalRow',
    ],
  });
});

it('names every key of a map spec', () => {
  expect(partsByKey(settingKeys('GeoMapSpec'), withSpecKey(REGIONS))).toEqual({
    nothing: ['data', 'fields'],
    title: ['chrome'],
    alt: ['a11y'],
    // The map loses its color channel here, and with it the scale.
    'colors + map': ['encoding'],
    // Points make it a symbol map.
    'type + map': ['points'],
    map: ['geo', 'lines'],
    legend: ['colorKey', 'legend'],
    'note:n1': ['callouts'],
    size: ['chromeLayout', 'height', 'width'],
    motion: ['animation', 'playback'],
    theme: ['locale', 'theme', 'watermark'],
  });
});

it('names every text around the drawing', () => {
  expect(partsByKey(schemaKeys('Chrome'), withNestedKey('chrome'))).toEqual({
    title: ['eyebrow', 'title'],
    subtitle: ['subtitle'],
    source: ['source'],
    byline: ['byline'],
    notes: ['footer'],
    theme: ['brand', 'logo'],
  });
});

it('names every encoding channel', () => {
  const channels = schemaKeys('Encoding<DataRow>');
  const set = withNestedKey('encoding');
  expect(partsByKey(channels, (key) => set(key, { field: 'Goal', type: 'nominal' }))).toEqual({
    // The row identity OpenStudio writes for its own marks.
    nothing: ['key'],
    alt: ['description'],
    labels: ['text', 'tooltip'],
    columns: [
      'angle',
      'color',
      'column',
      'detail',
      'facet',
      'opacity',
      'row',
      'size',
      'strokeDash',
      'theta',
      'x',
      'x2',
      'y',
      'y2',
    ],
  });
});

it.each([
  ['x', { 'axis:x': ['axis', 'format', 'scale', 'sort', 'title'], legend: ['legend'] }],
  ['color', { colors: ['axis', 'scale'], legend: ['format', 'legend', 'sort', 'title'] }],
])('names every option of the %s channel', (channel, looks) => {
  const base = { field: 'Area', type: 'nominal' };
  const set = withNestedKey('encoding');
  const options = partsByKey(schemaKeys('EncodingChannel<DataRow>'), (key, value) => [
    set(channel, base)[1],
    set(channel, { ...base, [key]: value })[1],
  ]);
  expect(options).toEqual({
    ...looks,
    columns: ['aggregate', 'bin', 'field', 'interval', 'timeUnit', 'type'],
    type: ['stack'],
    highlight: ['highlight'],
  });
});

it('names a setting at one width as the same setting on the chart', () => {
  const set = withNestedKey('overrides');
  const settings = partsByKey(schemaKeys('ChartSpecOverride'), (key, value) => [
    BARS,
    set('compact', { [key]: value })[1],
  ]);
  expect(settings).toEqual({
    title: ['chrome'],
    columns: ['encoding'],
    legend: ['legend'],
    labels: ['crosshair', 'endpointLabels', 'labels'],
    'note:n1': ['annotations'],
    motion: ['animation'],
    theme: ['watermark'],
    other: ['display'],
  });
});

it.each([
  ['the project', { ...BARS, 'x-newsroom': { desk: 'data' } }],
  ['the spec', { ...BARS, spec: { ...BARS.spec, 'x-newsroom': { desk: 'data' } } }],
])('calls an unknown extension key on %s other', (_where, extended) => {
  expect(changedParts(BARS, extended as StudioProject)).toEqual(['other']);
});
