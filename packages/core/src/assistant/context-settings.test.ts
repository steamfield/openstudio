/** Assistant context: chart and table settings, map geometry stripping, empty contexts and transcript reply targeting. */
import { expect, it } from 'vitest';
import { fixture } from '../../test/assistant-fixtures';
import { monthlyRates, springSequence } from '../../test/generate/sequence';
import { dataTable } from '../../test/generate/tables-custom';
import { prepareProject } from '../project';
import { buildAssistantContext, renderContext } from './context';
import { expected, mapSpec, SOURCE_HEADER, visitColumns } from './context.test-support';
import { addReplyChange, appendReplyText, endReply, type Transcript } from './transcript';

it('describes chart settings, columns, selection and checks without sending rows', () => {
  const project = fixture('visits');
  expect(
    buildAssistantContext(project, {
      sendRows: false,
      selected: { kind: 'series', name: 'Amazon' },
      checks: ['Missing source'],
    }),
  ).toEqual({ ...expected(project), selected: 'series:Amazon', checks: ['Missing source'] });
});

it('builds a table context with all settings and prepared rows', () => {
  const base = fixture('visits');
  const project = prepareProject(
    {
      ...base,
      chartType: 'table',
      // Keep these authored columns and their settings when reading the table.
      spec: { type: 'table', data: base.source, columns: [{ key: 'Month' }, { key: 'Visits' }] },
    },
    [],
  );
  const { data: _data, ...settings } = project.spec;
  expect(buildAssistantContext(project, { sendRows: true })).toEqual({
    settings,
    recipe: [],
    columns: [
      {
        name: 'Month',
        type: 'text',
        inSource: true,
        inChart: true,
        values: ['January', 'February'],
        valueCount: 2,
      },
      { name: 'Visits', type: 'number', inSource: true, inChart: true, min: 420, max: 550 },
    ],
    rows: { rows: base.source, total: 2, sample: false },
  });
});

it('strips map geometry and point rows from settings', () => {
  const base = fixture('visits');
  const project = prepareProject(
    {
      ...base,
      chartType: 'map',
      // Preserve the imported map geometry and channels without gallery defaults.
      spec: {
        type: 'map',
        data: base.source,
        geo: { features: { type: 'FeatureCollection', features: [] } },
        encoding: { key: { field: 'Month', type: 'nominal' } },
        points: {
          data: dataTable([{ lon: 1, lat: 2 }]).rows,
          longitude: { field: 'lon', type: 'quantitative' },
          latitude: { field: 'lat', type: 'quantitative' },
        },
      },
    },
    [],
  );
  if (!('type' in project.spec) || project.spec.type !== 'map') throw new Error('Expected map');
  const { data: _data, points, geo, ...other } = project.spec;
  if (!points) throw new Error('Expected points');
  const { data: _points, ...pointSettings } = points;
  expect(buildAssistantContext(project, { sendRows: false })).toEqual({
    settings: { ...other, geo: { ...geo, features: { featureCount: 0 } }, points: pointSettings },
    recipe: [],
    columns: [
      { name: 'Visits', type: 'number', inSource: true, inChart: true, min: 420, max: 550 },
      { name: 'lon', type: 'number', inSource: false, inChart: true, points: true, min: 1, max: 1 },
      { name: 'lat', type: 'number', inSource: false, inChart: true, points: true, min: 2, max: 2 },
    ],
  });
});

it('names a bundled map’s set where its boundaries would be, for the placeholder and an attached copy', () => {
  const base = fixture('visits');
  const mapWith = (features: unknown) =>
    prepareProject(
      {
        ...base,
        chartType: 'map',
        geography: { source: { kind: 'bundled', id: 'us-states' } },
        // Preserve the imported map geometry and channels without gallery defaults.
        spec: {
          type: 'map',
          data: base.source,
          geo: { features: features as never, projection: 'albersUsa' },
          encoding: { key: { field: 'Month', type: 'nominal' } },
        },
      },
      [],
    );
  const placeholder = {
    type: 'Topology',
    objects: { unattached: { type: 'GeometryCollection', geometries: [] } },
  };
  const attached = {
    type: 'FeatureCollection',
    features: ['a', 'b', 'c'].map((id) => ({
      type: 'Feature',
      id,
      properties: {},
      geometry: null,
    })),
  };
  const geoOf = (project: ReturnType<typeof mapWith>) =>
    (buildAssistantContext(project, { sendRows: false }).settings as { geo: unknown }).geo;
  expect(geoOf(mapWith(placeholder))).toEqual({
    projection: 'albersUsa',
    features: 'bundled: us-states',
  });
  expect(geoOf(mapWith(attached))).toEqual({
    projection: 'albersUsa',
    features: 'bundled: us-states',
  });
});

it('builds an empty table with no columns and no rows block', () => {
  const base = fixture('visits');
  const project = prepareProject(
    {
      ...base,
      chartType: 'table',
      source: [],
      // A real paste refuses empty data before this check runs.
      spec: { type: 'table', data: [], columns: [{ key: 'Month' }, { key: 'Visits' }] },
    },
    [],
  );
  const { data: _data, ...settings } = project.spec;
  expect(settings).toEqual({ type: 'table', columns: [] });
  expect(buildAssistantContext(project, { sendRows: true })).toEqual({
    settings: {},
    preparationProblem:
      'Waiting for data. Go to the Data step to continue setup or import a table.',
    columns: [],
    recipe: [],
  });
});

it('clones map settings and summarizes primary and detail geometry without changing the spec', () => {
  const spec = mapSpec();
  const project = prepareProject(
    {
      ...fixture('visits'),
      source: [],
      chartType: 'map',
      spec,
      columns: { secret: { hidden: true } },
    },
    [],
  );
  const original = structuredClone(project);
  const context = buildAssistantContext(project, { sendRows: true });
  expect(project).toEqual(original);
  if (
    !('type' in project.spec) ||
    project.spec.type !== 'map' ||
    !project.spec.chrome ||
    !project.spec.points?.longitude
  )
    throw new Error('Expected map');
  project.spec.chrome.title = 'Changed later';
  project.spec.points.longitude.field = 'changed';
  expect(context).toEqual({
    settings: {
      type: 'map',
      encoding: {},
      chrome: { title: 'Original' },
      geo: {
        features: { featureCount: 2 },
        objectKey: 'areas',
        detailLayers: [
          { id: 'detail', minZoom: 2, features: { featureCount: 1 } },
          { id: 'default-object', minZoom: 3, features: { featureCount: 1 } },
        ],
      },
      points: {
        longitude: { field: 'lon', type: 'quantitative' },
        latitude: { field: 'lat', type: 'quantitative' },
        key: { field: 'pointId', type: 'nominal' },
      },
    },
    recipe: [],
    columns: [
      { name: 'lon', type: 'number', inSource: false, inChart: true, points: true, min: 1, max: 1 },
      { name: 'lat', type: 'number', inSource: false, inChart: true, points: true, min: 2, max: 2 },
      { name: 'secret', type: 'text', inSource: false, inChart: false, hidden: true },
      // The key only names each point for its label, so it is data, not an identity.
      {
        name: 'pointId',
        type: 'text',
        inSource: false,
        inChart: true,
        points: true,
        values: ['p1'],
        valueCount: 1,
      },
    ],
    pointRows: { rows: [{ lon: 1, lat: 2, pointId: 'p1' }], total: 1, sample: false },
  });
});

it('renders an empty context with selection and checks without a data block', () => {
  expect(
    renderContext({
      settings: {},
      columns: [],
      recipe: [],
      selected: 'legend',
      checks: ['Missing title'],
    }),
  ).toBe(
    `${SOURCE_HEADER}\n\nSettings:\n{}\n\nColumns:\n[]\n\nRecipe:\n[]\n\nSelected: "legend"\n\nChecks:\n["Missing title"]`,
  );
});

it('updates only the matching assistant reply and leaves missing reply IDs unchanged', () => {
  const input: Transcript = {
    entries: [
      { role: 'you', id: 'a', text: 'Request' },
      { role: 'assistant', id: 'other', text: 'Earlier', changes: [], status: 'done' },
      { role: 'assistant', id: 'a', text: 'New', changes: [], status: 'running' },
      { role: 'divider', id: 'a', text: 'Provider and model' },
    ],
  };
  const original = structuredClone(input);
  const change = { label: 'Set title', operation: 'text.set', ref: 'chrome:title' } as const;
  const changed = addReplyChange(appendReplyText(input, 'a', ' reply'), 'a', change);
  const failed = endReply(changed, 'a', 'failed', 'Provider failed');
  expect(failed).toEqual({
    entries: [
      original.entries[0],
      original.entries[1],
      {
        role: 'assistant',
        id: 'a',
        text: 'New reply',
        changes: [change],
        status: 'failed',
        error: 'Provider failed',
      },
      original.entries[3],
    ],
  });
  expect(endReply(failed, 'a', 'done')).toEqual({
    entries: [
      original.entries[0],
      original.entries[1],
      { role: 'assistant', id: 'a', text: 'New reply', changes: [change], status: 'done' },
      original.entries[3],
    ],
  });
  expect(appendReplyText(input, 'missing', 'ignored')).toEqual(original);
  expect(addReplyChange(input, 'missing', change)).toEqual(original);
  expect(endReply(input, 'missing', 'stopped')).toEqual(original);
  expect(input).toEqual(original);
});

it('strips comparison rows while keeping the other drawing and override settings', () => {
  const base = fixture('visits');
  if ('type' in base.spec) throw new Error('Expected chart');
  const project = prepareProject(
    {
      ...base,
      spec: {
        ...base.spec,
        youDrawIt: {
          from: 'January',
          prompt: 'Guess',
          comparisonLine: [{ x: 'February', y: 999 }],
        },
        overrides: { compact: { chrome: { title: 'Small chart' } } },
      },
    },
    [],
  );
  const { data: _rows, ...settings } = base.spec;
  const original = structuredClone(project);
  expect(buildAssistantContext(project, { sendRows: false })).toEqual({
    settings: {
      ...settings,
      youDrawIt: { from: 'January', prompt: 'Guess' },
      overrides: { compact: { chrome: { title: 'Small chart' } } },
    },
    columns: visitColumns(),
    recipe: [],
  });
  expect(project).toEqual(original);
});

it('offers sequence timing for revision with rows off, without anchors, fitted bounds or note text', () => {
  const base = monthlyRates();
  const sequence = springSequence();
  const data = buildAssistantContext({ ...base, sequence }, { sendRows: false });
  expect(data.sequence).toEqual({
    supported: true,
    motion: base.spec.animation !== false,
    start: 'visible',
    intro: { style: 'draw', durationMs: 1200 },
    steps: sequence.steps.map(({ id, name, atMs, durationMs }) => ({ id, name, atMs, durationMs })),
  });
  expect(renderContext(data)).not.toContain('April low');
  const [trusted, untrusted] = renderContext(data).split('<data>\n');
  expect(trusted).not.toContain('Zoom to spring');
  expect(JSON.parse(untrusted.split('\n</data>')[0]).sequence).toEqual(data.sequence);
  expect(buildAssistantContext(base, { sendRows: true }).sequence).toEqual({
    supported: true,
    motion: base.spec.animation !== false,
    axes: {
      xType: 'utc',
      yType: 'linear',
      domains: { x: [1704067200000, 1733011200000], y: [5, 130] },
    },
    series: ['South', 'North', 'West'],
    annotationIds: [],
    steps: [],
  });
});

it('distinguishes supported charts from a broken point and shows the view only with permitted rows', () => {
  const sequence = springSequence();
  if (!sequence.annotations) throw Error('Missing notes');
  sequence.annotations[1] = {
    id: 'low',
    type: 'text',
    text: 'April low',
    point: { and: [{ field: 'Date', equal: '2024-04-02' }] },
  };
  const project = { ...monthlyRates(), sequence };
  const details = buildAssistantContext(project, { sendRows: true }).sequence;
  expect(details).toMatchObject({
    supported: true,
    valid: false,
    annotationIds: ['spring', 'low'],
    views: sequence,
  });
  expect(details?.problem).toContain('zoom');
  expect(buildAssistantContext(project, { sendRows: false }).sequence?.views).toBeUndefined();
});

it('explains line spacing in the editor assistant even when rows stay private', () => {
  const context = buildAssistantContext(fixture('revenue'), { sendRows: false });
  expect(renderContext(context).split('\n\n')).toContain(
    'Horizontal spacing follows elapsed time.',
  );
});
