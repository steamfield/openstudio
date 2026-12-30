/** The accepted plan is one replacement edit, with its provenance and agency credit. */
import { expect, it } from 'vitest';
import { applyOk, expectEdit, run } from '../../test/fixtures/operation-assertions';
import { filteredPublication } from '../../test/fixtures/phase-3-projects';
import { dataTable } from '../../test/generate/tables-custom';
import { assistantTools, WONT_EXPOSE } from '../assistant/tools';
import { profileColumns } from '../chart-types/assign';
import { suggestChartTypes } from '../chart-types/suggest';
import { importDelimited } from '../document';
import { pendingTableProject, tableProject } from '../new-chart';
import { importedFromResult } from '../opendata/columnar';
import { newProject, replacedSource, type StudioProject } from '../project';
import { checkDataOrigin } from '../project-format/data-origin';
import type { DataOrigin } from '../project-format/types';
import { tableOf } from '../spec-kind';
import { builtInTheme } from '../theme/built-in';
import { replacedData } from './import-open-data';
import { operations } from './registry';

const imported = importDelimited(
  dataTable([
    { State: 'Illinois', Rent: '1200' },
    { State: 'Iowa', Rent: '900' },
  ]).csv,
  (() => {
    let next = 0;
    return () => `rent-${++next}`;
  })(),
);
const mapping = {};
const origin: DataOrigin = {
  kind: 'opendata',
  title: 'Rent by state',
  datasets: ['hud/fair-market-rents'],
  sql: 'SELECT State, Rent FROM "hud/fair-market-rents"',
  params: [],
  retrievedAt: '2026-12-02T09:30:00Z',
  url: 'https://tryopendata.ai/datasets/hud/fair-market-rents',
};
const credit = { text: 'U.S. Department of Housing and Urban Development', href: origin.url };
const input = { imported, mapping, origin, credit };

it('replaces the complete pending table and sets provenance and linked credit in one result', () => {
  const theme = builtInTheme('broadsheet');
  if (!theme) throw new Error('Expected the built-in Broadsheet theme.');
  const before = pendingTableProject('HUD Fair Market Rents', theme);
  const snapshot = structuredClone(before);
  const replaced = tableProject(imported, theme);
  expectEdit(
    before,
    { name: 'data.importOpenData', input },
    {
      ...replaced,
      dataOrigin: origin,
      spec: {
        ...replaced.spec,
        chrome: { ...replaced.spec.chrome, title: before.spec.chrome?.title, source: credit },
      },
    },
    'Use OpenData data',
  );
  expect(before).toEqual(snapshot);
});

it('matches data.replaceData on an existing table with the same mapping and input', () => {
  const before = tableProject(importDelimited(dataTable([{ Place: 'Old', Amount: '1' }]).csv));
  const mapped = { Place: 'State', Amount: 'Rent' };
  const replaced = run(before, 'data.replaceData', { imported, mapping: mapped });
  if (!replaced.ok) throw new Error(replaced.message);
  expectEdit(
    before,
    { name: 'data.importOpenData', input: { ...input, mapping: mapped } },
    {
      ...replaced.project,
      dataOrigin: origin,
      spec: {
        ...replaced.project.spec,
        chrome: { ...replaced.project.spec.chrome, source: credit },
      },
    },
    'Use OpenData data',
  );
});

it('refuses an invalid origin with the exact checkDataOrigin message', () => {
  const badOrigin = { ...origin, retrievedAt: 'yesterday' };
  const message =
    'The project\'s "dataOrigin.retrievedAt" field must be a date and time such as 2026-12-02T09:30:00Z.';
  expect(() => checkDataOrigin(badOrigin)).toThrow(message);
  expect(
    run(pendingTableProject('Rent'), 'data.importOpenData', { ...input, origin: badOrigin }),
  ).toEqual({ ok: false, reason: 'refused', message });
});

it.each([
  [
    'an unknown origin kind',
    { ...input, origin: { ...origin, kind: 'upload' } },
    `The project's "dataOrigin.kind" field must be 'opendata'.`,
  ],
  [
    'a missing origin',
    { imported, mapping, credit },
    `The project's "dataOrigin" field must be an object.`,
  ],
])('refuses %s with the provenance checker message', (_name, invalid, message) => {
  expect(run(pendingTableProject('Rent'), 'data.importOpenData', invalid)).toEqual({
    ok: false,
    reason: 'refused',
    message,
  });
});

it.each([
  ['a non-object input', null, '“imported” must be an object.'],
  ['a missing credit', { imported, mapping, origin }, '“credit.text” must be text.'],
  [
    'a non-text credit',
    { ...input, credit: { text: 42, href: credit.href } },
    '“credit.text” must be text.',
  ],
  [
    'an empty credit text',
    { ...input, credit: { ...credit, text: '' } },
    '“credit.text” must be non-empty text.',
  ],
  [
    'a whitespace credit link',
    { ...input, credit: { ...credit, href: ' ' } },
    '“credit.href” must be non-empty text.',
  ],
  ['a missing mapping', { imported, origin, credit }, '“mapping” must be an object.'],
  [
    'malformed imported rows',
    { ...input, imported: { ...imported, rows: false } },
    '“imported.rows” must be a list of row objects.',
  ],
  [
    'an unknown imported field type',
    { ...input, imported: { ...imported, fields: { Rent: 'currency' } } },
    '“imported.fields.Rent” must be one of text, number, date; received "currency".',
  ],
])('refuses %s before running', (_name, invalid, message) => {
  expect(run(pendingTableProject('Rent'), 'data.importOpenData', invalid)).toEqual({
    ok: false,
    reason: 'input',
    message,
  });
});

it('data.replaceData clears earlier provenance while preserving the rest of the replacement', () => {
  const before = pendingTableProject('Rent');
  const next = tableProject(imported);
  expectEdit(
    { ...before, dataOrigin: origin },
    { name: 'data.replaceData', input: { imported, mapping } },
    { ...next, spec: { ...next.spec, chrome: before.spec.chrome } },
    'Replace data',
  );
});

it('a replacement discards the old query even before a fresh origin is attached', () => {
  const before = tableProject(imported);
  const replacement = replacedData({ ...before, dataOrigin: origin }, imported, mapping);
  expect(replacement.project).not.toHaveProperty('dataOrigin');
});

it('registers the import for editor commands and deliberately excludes it from model tools', () => {
  expect(operations['data.importOpenData'].name).toBe('data.importOpenData');
  expect(WONT_EXPOSE).toContain('data.importOpenData');
  expect(assistantTools().map((tool) => tool.operation)).not.toContain('data.importOpenData');
});

it.each([
  ['data.importOpenData', input],
  ['data.replaceData', { imported, mapping }],
] as const)('%s starts a pending table in the layout its own columns need', (name, change) => {
  const pending = pendingTableProject('Rent');
  const wide = importDelimited(
    'State,County,Households,Renters,Median rent\nIllinois,Cook,2086940,891234,1200.5',
  );
  const layoutAfter = (data: typeof imported) =>
    tableOf(applyOk(pending, name, { ...change, imported: data }).project.spec)?.mobileLayout;
  expect([tableOf(pending.spec)?.mobileLayout, layoutAfter(imported), layoutAfter(wide)]).toEqual([
    'priority',
    'scroll',
    'priority',
  ]);
});

it.each(['scroll', 'cards'] as const)(
  'keeps the %s layout an author chose before the data came',
  (layout) => {
    const chosen = applyOk(pendingTableProject('Rent'), 'table.setPhoneLayout', {
      layout,
    }).project;
    const wide = importDelimited(
      'State,County,Households,Renters,Median rent\nIllinois,Cook,2086940,891234,1200.5',
    );
    for (const data of [imported, wide]) {
      const filled = applyOk(chosen, 'data.importOpenData', { ...input, imported: data }).project;
      expect(tableOf(filled.spec)?.mobileLayout).toBe(layout);
    }
  },
);

it('keeps the settings of a table that already has columns when its data is replaced', () => {
  const before = applyOk(tableProject(imported), 'table.setPhoneLayout', {
    layout: 'priority',
  }).project;
  const next = applyOk(before, 'data.importOpenData', {
    ...input,
    imported: importDelimited('State,Rent\nOhio,900.25\nUtah,1100.5'),
  }).project;
  expect(tableOf(next.spec)).toMatchObject({
    mobileLayout: 'priority',
    columns: tableOf(before.spec)?.columns,
  });
});

it('keeps authored content, publishing and layout when filling a pending table', () => {
  const pending = pendingTableProject('An authored title');
  const spec = tableOf(pending.spec);
  if (!spec) throw new Error('Expected a pending table.');
  const before = {
    ...pending,
    published: { columns: 'chart', getTheData: [] },
    spec: {
      ...spec,
      chrome: {
        ...pending.spec.chrome,
        subtitle: 'An authored subtitle',
        footer: 'An authored note',
        byline: 'An author',
        logo: false,
      },
      type: 'table',
      pagination: { pageSize: 25 },
      mobileLayout: 'scroll',
    },
  } satisfies StudioProject;
  const snapshot = structuredClone(before);
  const data = tableProject(imported);
  expectEdit(
    before,
    { name: 'data.importOpenData', input },
    {
      ...before,
      source: data.source,
      sourceKey: data.sourceKey,
      sourceFields: data.sourceFields,
      sourceColumns: data.sourceColumns,
      columns: data.columns,
      dataOrigin: origin,
      spec: {
        ...before.spec,
        type: 'table',
        data: data.spec.data,
        fields: data.spec.fields,
        ...('columns' in data.spec && { columns: data.spec.columns }),
        rowKey: imported.key,
        chrome: { ...before.spec.chrome, source: credit },
      },
    },
    'Use OpenData data',
  );
  expect(before).toEqual(snapshot);
});

it.each([
  [
    'a chart',
    newProject(
      /* Keep the imported channels and metadata that this test reads. */ {
        mark: 'point',
        data: [{ id: 'old' }],
        fields: { id: { type: 'text', role: 'identity' } },
        encoding: {
          key: { field: 'id', type: 'nominal' },
          x: { field: 'id', type: 'nominal' },
          y: { field: 'id', type: 'nominal' },
        },
      },
    ),
  ],
  [
    'a map',
    newProject(
      /* Preserve the imported map geometry and channels without gallery defaults. */ {
        type: 'map',
        data: [{ id: 'old' }],
        fields: { id: { type: 'text', role: 'identity' } },
        geo: { features: { type: 'FeatureCollection', features: [] } },
        encoding: {
          key: { field: 'id', type: 'nominal' },
          color: { field: 'id', type: 'nominal' },
        },
      },
    ),
  ],
] as const)(
  'keeps %s with only an identity column in both replacement operations',
  (_name, before) => {
    const snapshot = structuredClone(before);
    const replaced = replacedSource(before, imported, mapping).project;
    expectEdit(
      before,
      { name: 'data.replaceData', input: { imported, mapping } },
      replaced,
      'Replace data',
    );
    expectEdit(
      before,
      { name: 'data.importOpenData', input },
      {
        ...replaced,
        dataOrigin: origin,
        spec: { ...replaced.spec, chrome: { ...replaced.spec.chrome, source: credit } },
      },
      'Use OpenData data',
    );
    expect(before).toEqual(snapshot);
  },
);

it.each([
  'javascript:alert(1)',
  'ftp://example.com/data',
  'mailto:author@example.com',
  'not a URL',
])('refuses the unsafe credit link %s before importing', (href) => {
  expect(
    run(pendingTableProject('Rent'), 'data.importOpenData', {
      ...input,
      credit: { ...credit, href },
    }),
  ).toEqual({
    ok: false,
    reason: 'input',
    message: '“credit.href” must be a link that starts with http:// or https://.',
  });
});

it('renames a mapped heading and keeps an extra privately in the same edit as the credit', () => {
  const before = tableProject(importDelimited(dataTable([{ Place: 'Ohio' }]).csv));
  const result = run(before, 'data.importOpenData', {
    ...input,
    mapping: { Place: 'State' },
    renameMapped: ['Place'],
    keepExtra: ['Rent'],
  });
  if (!result.ok) throw new Error(result.message);
  const next = result.project;
  expect(result.label).toBe('Use OpenData data');
  expect(next.source).toEqual([
    { _rowId: 'rent-1', State: 'Illinois', Rent: 1200 },
    { _rowId: 'rent-2', State: 'Iowa', Rent: 900 },
  ]);
  expect(next.columns).toEqual({ State: before.columns?.Place, Rent: imported.columns?.Rent });
  expect(next.sourceColumns).toEqual([
    { key: 'State', label: 'State', sortable: true, priority: 1 },
  ]);
  expect(tableOf(next.spec)?.columns).toEqual(next.sourceColumns);
  expect(next.spec.chrome).toEqual({ ...before.spec.chrome, source: credit });
  expect(next.dataOrigin).toEqual(origin);
});

it('refuses replacement choices on a first import that would show every field', () => {
  expect(
    run(pendingTableProject('Rent'), 'data.importOpenData', { ...input, keepExtra: ['Rent'] }),
  ).toEqual({
    ok: false,
    reason: 'refused',
    message: 'A first import uses every heading. Remove the replacement choices.',
  });
});

const rents = tableProject(imported);
const withNote = filteredPublication();

it.each([
  [
    'data.setCells',
    rents,
    { start: { row: 0, column: 'Rent' }, cells: [['1240']] },
    'Edit Rent, row 1',
  ],
  ['data.insertRows', rents, { at: 1, count: 1 }, 'Add a row'],
  ['data.deleteRows', rents, { rows: ['rent-1'] }, 'Delete row 1'],
  ['data.addColumn', rents, { name: 'Note' }, 'Add the column “Note”'],
  ['data.deleteColumn', withNote, { column: 'Note' }, 'Delete the column Note'],
  [
    'data.editSource',
    rents,
    { source: rents.source.slice(1), sourceFields: rents.sourceFields },
    'Edit the data',
  ],
  ['data.setHeaderRow', rents, { on: false }, 'Read the first row as data'],
  ['data.transpose', rents, {}, 'Swap rows and columns'],
] as const)('drops the saved query on %s', (name, project, change, label) => {
  const before = { ...project, dataOrigin: origin };
  const edited = applyOk(before, name, change);
  expect(edited.label).toBe(label);
  expect(edited.project).not.toHaveProperty('dataOrigin');
  expect(before.dataOrigin).toEqual(origin);
});

it.each([
  ['data.renameColumn', rents, { column: 'Rent', name: 'Cost' }, 'Rename Rent to Cost'],
  [
    'data.setColumnHidden',
    withNote,
    { column: 'Note', hidden: true },
    'Hide Note from the chart and from readers',
  ],
  ['data.setColumnType', rents, { column: 'Rent', type: 'text' }, 'Read Rent as text'],
  ['data.setFilter', rents, { column: 'State', value: 'Iowa' }, 'Filter to State Iowa'],
  [
    'recipe.setSort',
    rents,
    { by: [{ column: 'Rent', direction: 'ascending' }] },
    'Sort by Rent, smallest first',
  ],
  ['data.setHeaderRow', rents, { on: true }, 'Use the first row as the header'],
  [
    'data.editSource',
    rents,
    { source: rents.source, sourceFields: rents.sourceFields },
    'Edit the data',
  ],
] as const)('keeps the saved query on %s', (name, project, change, label) => {
  const edited = applyOk({ ...project, dataOrigin: origin }, name, change);
  expect({ label: edited.label, origin: edited.project.dataOrigin }).toEqual({ label, origin });
});

it('a fresh OpenData year series reads like paste and keeps its query and year filter on refresh', () => {
  const result = {
    columns: ['year', 'series', 'life'],
    rows: [
      [2019, 'Japan', 84],
      [2020, 'Japan', 85],
      [2019, 'Brazil', 75],
      [2020, 'Brazil', 76],
    ],
  };
  const query = {
    ...origin,
    sql: 'SELECT year, series, life FROM "health/life" WHERE year >= ?',
    params: [2019],
  };
  const call = {
    name: 'data.importOpenData',
    input: { ...input, origin: query, imported: importedFromResult(result) },
  } as const;
  const accepted = applyOk(pendingTableProject('Life'), call.name, call.input);
  expect(accepted.label).toBe('Use OpenData data');
  const table = accepted.project;
  expect(table.columns?.year).toEqual({
    format: { type: 'date', date: 'YYYY' },
    importedAs: 'year',
  });
  expect(suggestChartTypes(profileColumns(table.spec), undefined, table.source)).toEqual([
    'line',
    'area',
    'column',
  ]);
  const line = applyOk(table, 'chartType.choose', { type: 'line' }).project;
  expect('encoding' in line.spec && line.spec.encoding).toEqual({
    key: { field: '_rowId', type: 'nominal' },
    x: { field: 'year', type: 'temporal' },
    y: { field: 'life', type: 'quantitative' },
    color: { field: 'series', type: 'nominal' },
  });
  const filtered = applyOk(line, 'recipe.setFilter', {
    match: 'all',
    conditions: [{ column: 'year', op: 'gte', value: '2020' }],
  }).project;
  const refreshed = applyOk(filtered, call.name, call.input).project;
  expect(refreshed.spec.data.map(({ year, series, life }) => [year, series, life])).toEqual([
    ['2020', 'Japan', 85],
    ['2020', 'Brazil', 76],
  ]);
  expect(refreshed.dataOrigin).toEqual(query);
  expect(refreshed.source.map(({ year, series, life }) => [year, series, life])).toEqual([
    ['2019', 'Japan', 84],
    ['2020', 'Japan', 85],
    ['2019', 'Brazil', 75],
    ['2020', 'Brazil', 76],
  ]);
});

it('a saved numeric year filter keeps its reading and query on OpenData refresh', () => {
  const imported = importedFromResult({
    columns: ['year', 'series', 'life'],
    rows: [
      [2019, 'Japan', 84],
      [2020, 'Japan', 85],
      [2019, 'Brazil', 75],
      [2020, 'Brazil', 76],
    ],
  });
  const filtered = applyOk(tableProject(imported), 'recipe.setFilter', {
    match: 'all',
    conditions: [{ column: 'year', op: 'gte', value: '2020' }],
  }).project;
  const refreshed = applyOk({ ...filtered, dataOrigin: origin }, 'data.importOpenData', {
    ...input,
    imported,
  });
  expect(refreshed.label).toBe('Use OpenData data');
  expect(refreshed.project.dataOrigin).toEqual(origin);
  expect(refreshed.project.columns?.year).toEqual(filtered.columns?.year);
  expect(refreshed.project.recipe).toEqual(filtered.recipe);
  expect(refreshed.project.spec.data.map(({ year, series, life }) => [year, series, life])).toEqual(
    [
      [2020, 'Japan', 85],
      [2020, 'Brazil', 76],
    ],
  );
});

it('warns about the imported source after a paste but respects an edited name on the same link', () => {
  const accepted = applyOk(pendingTableProject('Rent'), 'data.importOpenData', input);
  expect(accepted.label).toBe('Use OpenData data');
  const next = importDelimited('State,Rent\nOhio,950');
  const replace = { imported: next, mapping };
  const result = applyOk(accepted.project, 'data.replaceData', replace);
  const { dataOrigin: _origin, ...before } = accepted.project;
  expect(result).toEqual({
    ok: true,
    label: 'Replace data',
    notice:
      'The previous query was removed. The source still says “U.S. Department of Housing and Urban Development”. Edit Source name in Visualize under Annotate.',
    project: { ...before, source: next.rows, spec: { ...before.spec, data: next.rows } },
  });
  const edited = applyOk(accepted.project, 'text.set', { key: 'source', text: 'Local survey' });
  const custom = applyOk(edited.project, 'data.replaceData', replace);
  expect([custom.label, custom.notice, custom.project.spec.chrome?.source]).toEqual([
    'Replace data',
    undefined,
    { ...credit, text: 'Local survey' },
  ]);
});

it('remembers an imported agency credit that links to a separate website', () => {
  const agency = { text: 'HUD', href: 'https://www.hud.gov/' };
  const accepted = applyOk(pendingTableProject('Rent'), 'data.importOpenData', {
    ...input,
    credit: agency,
  });
  expect(accepted.label).toBe('Use OpenData data');
  const replace = { imported: importDelimited('State,Rent\nOhio,950'), mapping };
  const result = applyOk(accepted.project, 'data.replaceData', replace);
  expect([result.label, result.notice, result.project.spec.chrome?.source]).toEqual([
    'Replace data',
    'The previous query was removed. The source still says “HUD”. Edit Source name in Visualize under Annotate.',
    agency,
  ]);
});
