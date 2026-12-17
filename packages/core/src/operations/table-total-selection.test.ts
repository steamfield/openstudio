/** A totals choice belongs to a shown column, even after rebuilding or reopening the table. */
import { expect, it } from 'vitest';
import { applyOk, run } from '../../test/fixtures/operation-assertions';
import { tableSpec } from '../../test/generate/tables-custom';
import { importDelimited } from '../document';
import { newChartFromText } from '../new-chart';
import { newProject, parseProject, type StudioProject, serializeProject } from '../project';
import { reviewReplacement } from '../replacement-review';
import { tableOf } from '../spec-kind';
import type { OperationName } from './types';

const routes = newChartFromText('Route,Neighborhood,Trips\n7,River Grove,1200\n19,Downtown,800');
const repair =
  'Totals are off because no selected numeric column is shown. Choose columns to total in Refine.';
const trips = { ref: 'column:Trips' };
const route = { ref: 'column:Route' };

function edit(
  project: StudioProject,
  name: OperationName,
  input: unknown,
  label: string,
  notice?: string,
) {
  const result = applyOk(project, name, input, { newId: () => name });
  expect([result.label, result.notice]).toEqual([label, notice]);
  return result.project;
}

function select(project = routes, ...columns: { ref: string; columnIndex?: number }[]) {
  return edit(
    project,
    'table.setTotalRow',
    { show: true, columns: columns.length ? columns : [trips] },
    'Choose columns to total',
  );
}

function reopen(project: StudioProject) {
  const saved = parseProject(serializeProject(project));
  expect(saved).toEqual(project);
  return saved;
}

const routeColumn = { key: 'Route', label: 'Route', sortable: true, total: false };
const neighborhood = { key: 'Neighborhood', label: 'Neighborhood', sortable: true, total: false };
const tripColumn = { key: 'Trips', label: 'Trips', sortable: true, total: true };
const chosen = [routeColumn, neighborhood, tripColumn];

it('turns off the last hidden total and restores its settings under a changed name', () => {
  const hidden = edit(select(), 'tableColumn.hide', trips, 'Hide the Trips column', repair);
  expect(hidden.columns?.Trips.tableColumn).toEqual({
    label: 'Trips',
    sortable: true,
    total: true,
  });
  expect(tableOf(hidden.spec)?.totalRow).toBeUndefined();
  expect(hidden.sourceColumns).toEqual([routeColumn, neighborhood]);
  // Only the stored column can carry the choice through this rename.
  const renamed = edit(
    reopen(hidden),
    'data.renameColumn',
    { column: 'Trips', name: 'Rides' },
    'Rename Trips to Rides',
  );
  const shown = edit(renamed, 'table.showColumn', { field: 'Rides' }, 'Show the Rides column');
  const again = edit(shown, 'table.setTotalRow', { show: true }, 'Show a totals row');
  const columns = [routeColumn, neighborhood, { ...tripColumn, key: 'Rides', label: 'Rides' }];
  expect(reopen(again).sourceColumns).toEqual(columns);
  expect(tableOf(again.spec)?.columns).toEqual(columns);
  expect(tableOf(again.spec)?.totalRow).toBe(true);
});

it('refuses to turn totals back on without a shown selection', () => {
  const hidden = edit(select(), 'tableColumn.hide', trips, 'Hide the Trips column', repair);
  expect(run(reopen(hidden), 'table.setTotalRow', { show: true })).toEqual({
    ok: false,
    reason: 'refused',
    message: 'Choose a visible numeric column to total.',
  });
});

it('replaces a hidden choice when the author chooses a different sum', () => {
  const hidden = edit(
    select(routes, trips, route),
    'tableColumn.hide',
    trips,
    'Hide the Trips column',
  );
  const next = select(hidden, route);
  expect(next.columns?.Trips.tableColumn).toEqual({ label: 'Trips', sortable: true, total: false });
  const shown = edit(next, 'table.showColumn', { field: 'Trips' }, 'Show the Trips column');
  expect(tableOf(reopen(shown).spec)?.columns).toEqual([
    { ...routeColumn, total: true },
    neighborhood,
    { ...tripColumn, total: false },
  ]);
});

it('excludes a new column even if it reuses a deleted selected name', () => {
  const hidden = edit(
    select(routes, trips, route),
    'tableColumn.hide',
    trips,
    'Hide the Trips column',
  );
  const deleted = edit(hidden, 'data.deleteColumn', { column: 'Trips' }, 'Delete the column Trips');
  const added = edit(deleted, 'data.addColumn', { name: 'Trips' }, 'Add the column “Trips”');
  const shown = edit(added, 'table.showColumn', { field: 'Trips' }, 'Show the Trips column');
  const expected = [
    { ...routeColumn, total: true },
    neighborhood,
    { key: 'Trips', label: 'Trips', priority: 2, sortable: true, total: false },
  ];
  expect(reopen(shown).sourceColumns).toEqual(expected);
  expect(tableOf(shown.spec)?.columns).toEqual(expected);
  expect(tableOf(shown.spec)?.totalRow).toBe(true);
});

it('keeps the selected instance of a repeated field through reorder and reload, then clears an ambiguous rebuild', () => {
  const repeated = newProject(
    tableSpec(routes.spec.data, {
      fields: routes.spec.fields,
      columns: [
        { key: 'Trips', label: 'Count' },
        { key: 'Route' },
        { key: 'Trips', label: 'Trips' },
      ],
    }),
  );
  const selected = select(repeated, { ...trips, columnIndex: 2 });
  const moved = edit(
    selected,
    'tableColumn.move',
    { ...trips, columnIndex: 2, to: 0 },
    'Move the Trips column to position 1',
  );
  const expected = [
    { key: 'Trips', label: 'Trips', total: true },
    { key: 'Trips', label: 'Count', total: false },
    { key: 'Route', total: false },
  ];
  expect(reopen(moved).sourceColumns).toEqual(expected);
  expect(tableOf(moved.spec)?.columns).toEqual(expected);
  // Choosing the type afresh collapses both instances to one.
  const rebuilt = edit(
    moved,
    'chartType.choose',
    { type: 'table', assignment: {} },
    'Change chart type to Table',
    repair,
  );
  expect(tableOf(rebuilt.spec)?.totalRow).toBeUndefined();
  expect(rebuilt.sourceColumns?.map(({ key, total }) => [key, total])).toEqual([
    ['Route', false],
    ['Neighborhood', false],
    ['Trips', false],
  ]);
});

it('keeps an imported partial selection as written and excludes only new recipe outputs', () => {
  const partial = newProject(
    tableSpec(routes.spec.data, {
      columns: [
        { key: 'Trips', align: 'right' },
        { key: 'Route', total: false },
      ],
      totalRow: { label: 'All trips' },
    }),
  );
  const derived = edit(
    reopen(partial),
    'recipe.derive',
    { transform: { calculate: { op: '*', field: 'Trips', value: 2 }, as: 'Double' } },
    'Add the step “Derived: Double = Trips × 2”',
  );
  expect(tableOf(reopen(derived).spec)?.columns).toEqual([
    { key: 'Trips', align: 'right' },
    { key: 'Route', total: false },
    { key: 'Double', label: 'Double', sortable: true, total: false },
  ]);
  expect(tableOf(derived.spec)?.totalRow).toEqual({ label: 'All trips' });
});

it('keeps the implicit default for legacy totals when creating a recipe output', () => {
  const legacy = edit(routes, 'table.setTotalRow', { show: true }, 'Show a totals row');
  const summary = edit(
    legacy,
    'data.setSummary',
    { groupby: ['Route'], field: 'Trips', op: 'count' },
    'Summarize: count of rows by Route',
  );
  expect(tableOf(reopen(summary).spec)?.columns).toEqual([
    { key: 'Route', label: 'Route', sortable: true },
    { key: 'Row count', label: 'Row count', sortable: true },
  ]);
  expect(tableOf(summary.spec)?.totalRow).toBe(true);
});

it('keeps a chosen recipe output in place on refresh and turns totals off when it disappears', () => {
  const summary = edit(
    routes,
    'data.setSummary',
    { groupby: ['Route'], field: 'Trips', op: 'count' },
    'Summarize: count of rows by Route',
  );
  const count = { ref: 'column:Row count' };
  const selected = select(summary, count);
  const moved = edit(
    selected,
    'tableColumn.move',
    { ...count, to: 0 },
    'Move the Row count column to position 1',
  );
  const sorted = edit(
    reopen(moved),
    'recipe.setSort',
    { by: [{ column: 'Route', direction: 'descending' }] },
    'Sort by Route, largest first',
  );
  expect(tableOf(sorted.spec)?.columns).toEqual([
    { key: 'Row count', label: 'Row count', sortable: true, total: true },
    routeColumn,
  ]);
  // Clearing the recipe resurfaces the other source columns. None was selected.
  const cleared = edit(sorted, 'data.clearSummary', {}, 'Remove the summary', repair);
  const expected = [routeColumn, neighborhood, { ...tripColumn, total: false }];
  expect(reopen(cleared).sourceColumns).toEqual(expected);
  expect(tableOf(cleared.spec)?.columns).toEqual(expected);
  expect(tableOf(cleared.spec)?.totalRow).toBeUndefined();
});

it('retains a choice across a mapped replacement and excludes an incoming extra', () => {
  const imported = importDelimited('Route,Neighborhood,Boardings,Cost\n7,River Grove,1400,17');
  const replaced = edit(
    select(),
    'data.replaceData',
    { imported, mapping: { Trips: 'Boardings' }, renameMapped: ['Trips'], keepExtra: ['Cost'] },
    'Replace data',
  );
  const shown = edit(replaced, 'table.showColumn', { field: 'Cost' }, 'Show the Cost column');
  const expected = [
    routeColumn,
    neighborhood,
    { ...tripColumn, key: 'Boardings', label: 'Boardings' },
    { key: 'Cost', label: 'Cost', sortable: true, priority: 2, total: false },
  ];
  expect(reopen(shown).sourceColumns).toEqual(expected);
  expect(tableOf(shown.spec)?.columns).toEqual(expected);
  expect(tableOf(shown.spec)?.totalRow).toBe(true);
});

it('reports the loss of a numeric selection on replacement to the author and agent', () => {
  const before = select();
  const input = {
    imported: importDelimited('Route,Neighborhood,Trips\n19,Downtown,unknown'),
    mapping: {},
  };
  const after = edit(before, 'data.replaceData', input, 'Replace data', repair);
  expect(tableOf(reopen(after).spec)?.totalRow).toBeUndefined();
  expect(tableOf(after.spec)?.columns).toEqual(chosen);
  expect(reviewReplacement(before, after, input, 'agent').notices).toEqual([repair]);
});

it('recovers the chosen field after reopening another chart type and returning to Table', () => {
  const bar = edit(
    select(),
    'chartType.choose',
    { type: 'bar', assignment: { labels: ['Neighborhood'], values: ['Trips'] } },
    'Change chart type to Bar',
  );
  const table = edit(
    reopen(bar),
    'chartType.choose',
    { type: 'table' },
    'Change chart type to Table',
  );
  const expected = [
    { ...routeColumn, priority: 1 },
    { ...neighborhood, priority: 1 },
    { ...tripColumn, priority: 2 },
  ];
  expect(table.sourceColumns).toEqual(expected);
  expect(tableOf(table.spec)?.columns).toEqual(expected);
  const again = edit(table, 'table.setTotalRow', { show: true }, 'Show a totals row');
  expect(tableOf(reopen(again).spec)?.totalRow).toBe(true);
});

it.each([
  [
    'data.setHeaderRow',
    { on: false },
    'Read the first row as data',
    ['Column 1', 'Column 2', 'Column 3'],
  ],
  ['data.transpose', {}, 'Swap rows and columns', ['7', '19', 'Route']],
] as const)('requires a new choice when %s replaces the headings', (name, input, label, keys) => {
  const next = edit(
    select(),
    name,
    input,
    label,
    `The chart's fields were chosen again for the new headings. ${repair}`,
  );
  expect(tableOf(reopen(next).spec)?.totalRow).toBeUndefined();
  expect(next.sourceColumns?.map(({ key, total }) => [key, total])).toEqual(
    keys.map((key) => [key, false]),
  );
});

it('keeps a selected recipe field on a trip through Bar without adding it to source columns', () => {
  const summary = edit(
    routes,
    'data.setSummary',
    { groupby: ['Neighborhood'], field: 'Trips', op: 'count' },
    'Summarize: count of rows by Neighborhood',
  );
  const selected = select(summary, { ref: 'column:Row count' });
  const bar = edit(
    selected,
    'chartType.choose',
    { type: 'bar', assignment: { labels: ['Neighborhood'], values: ['Row count'] } },
    'Change chart type to Bar',
  );
  const table = edit(
    reopen(bar),
    'chartType.choose',
    { type: 'table' },
    'Change chart type to Table',
  );
  expect(bar.columns?.['Row count']?.tableColumn).toEqual({ total: true });
  expect(table.columns).toEqual(selected.columns);
  expect(tableOf(reopen(table).spec)?.columns).toEqual([
    { ...neighborhood, priority: 1 },
    { key: 'Row count', label: 'Row count', sortable: true, priority: 1, total: true },
  ]);
  expect(table.sourceColumns).toEqual([
    { ...neighborhood, priority: 1 },
    routeColumn,
    { ...tripColumn, total: false },
  ]);
});

it('does not revive an old hidden sum when an extra reuses a dropped heading', () => {
  const hidden = edit(
    select(routes, trips, route),
    'tableColumn.hide',
    trips,
    'Hide the Trips column',
  );
  const dropped = edit(
    hidden,
    'data.replaceData',
    { imported: importDelimited('Route,Neighborhood\n7,River Grove'), mapping: {} },
    'Replace data',
    'Trips was not in the new data and was removed.',
  );
  const extra = edit(
    dropped,
    'data.replaceData',
    {
      imported: importDelimited('Route,Neighborhood,Trips\n7,River Grove,14'),
      mapping: {},
      keepExtra: ['Trips'],
    },
    'Replace data',
  );
  const shown = edit(extra, 'table.showColumn', { field: 'Trips' }, 'Show the Trips column');
  expect(tableOf(reopen(shown).spec)?.columns).toEqual([
    { ...routeColumn, total: true },
    neighborhood,
    { ...tripColumn, total: false },
  ]);
});

it('does not transfer a selection to a different column with the same name after transposing', () => {
  const before = select(newChartFromText('Area,Trips,Cost\nTrips,11,12\nCost,2,3'));
  const after = edit(before, 'data.transpose', {}, 'Swap rows and columns', repair);
  expect(tableOf(after.spec)?.totalRow).toBeUndefined();
  expect(reopen(after).sourceColumns?.map(({ key, total }) => [key, total])).toEqual([
    ['Area', false],
    ['Trips', false],
    ['Cost', false],
  ]);
});

it('does not switch off an imported partial configuration on an unrelated title edit', () => {
  const before = newProject(
    tableSpec(routes.spec.data, {
      columns: [{ key: 'Trips', total: false }, { key: 'Neighborhood' }],
      totalRow: { label: 'Trips' },
    }),
  );
  const after = edit(before, 'document.rename', { title: 'Routes' }, 'Rename to “Routes”');
  expect(after).toEqual({ ...before, spec: { ...before.spec, chrome: { title: 'Routes' } } });
});

it('keeps a stack that reuses its input heading separate from the chosen source column', () => {
  const stacked = edit(
    select(),
    'recipe.stack',
    { columns: ['Route', 'Trips'], key: 'Measure', value: 'Trips' },
    'Stack 2 columns into Measure / Trips',
    repair,
  );
  expect(tableOf(stacked.spec)?.totalRow).toBeUndefined();
  expect(tableOf(reopen(stacked).spec)?.columns).toEqual([
    neighborhood,
    { key: 'Measure', label: 'Measure', sortable: true, total: false },
    { ...tripColumn, total: false },
  ]);
  const selected = select(stacked);
  const restored = edit(
    selected,
    'recipe.removeStep',
    { id: 'recipe.stack' },
    'Remove the step “Stacked 2 columns into Measure / Trips”',
    repair,
  );
  expect(tableOf(reopen(restored).spec)?.columns).toEqual([
    neighborhood,
    routeColumn,
    { ...tripColumn, total: false },
  ]);
  expect(tableOf(restored.spec)?.totalRow).toBeUndefined();
});

it('excludes a new field while the only explicit flag sits on a hidden column', () => {
  const partial = newProject(
    tableSpec(routes.spec.data, {
      columns: [{ key: 'Trips' }, { key: 'Route', total: false }],
      totalRow: true,
    }),
  );
  const hidden = edit(partial, 'tableColumn.hide', route, 'Hide the Route column');
  const added = edit(hidden, 'data.addColumn', { name: 'Cost' }, 'Add the column “Cost”');
  const shown = edit(added, 'table.showColumn', { field: 'Cost' }, 'Show the Cost column');
  expect(tableOf(reopen(shown).spec)?.columns).toEqual([
    { key: 'Trips' },
    { key: 'Cost', label: 'Cost', sortable: true, priority: 2, total: false },
  ]);
});
