/** Derive operations through the registry, preparation, refusals and named undo history. */
import type { DataRow } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { after } from '../../test/fixtures/broken-recipe';
import { run } from '../../test/fixtures/operation-assertions';
import { ProjectFormatError } from '../errors';
import { prepareProject, type StudioProject } from '../project';
import type { DeriveTransform, RecipeStep } from '../recipe/types';
import { chartOf } from '../spec-kind';
import { calculation, expectDerived, first, rows, table } from './recipe-derive.test-support';
import { operations } from './registry';
import { OperationInputError, OperationRefusedError } from './types';

const sorted: RecipeStep = {
  id: 'sort',
  owner: 'data',
  kind: 'sort',
  by: [{ column: 'Margin', direction: 'descending' }],
};

/** A chart holding d after the source loses Cost, with an optional later step to edit. */
function brokenDeriveChart(withLater = false): StudioProject {
  const later: RecipeStep = {
    id: 'later',
    owner: 'data',
    kind: 'derive',
    transform: { calculate: { op: 'abs', field: 'Rate' }, as: 'More' },
  };
  const prepared = prepareProject(table, [{ ...first, id: 'd' }, ...(withLater ? [later] : [])]);
  const chart = after(prepared, 'chartType.choose', {
    type: 'line',
    assignment: { labels: ['Date'], values: ['Rate'] },
  });
  return after(chart, 'data.replaceData', {
    imported: {
      rows: rows.map(({ Cost: _cost, ...row }, index) => ({ ...row, _rowId: `r${index}` })),
      fields: { Date: 'date', Region: 'text', Rate: 'number' },
      key: '_rowId',
    },
    mapping: {},
  });
}

it.each<[string, DeriveTransform, string, DataRow[]]>([
  [
    'calculate',
    calculation,
    'Margin = Rate − Cost',
    rows.map((row, index) => ({ ...row, Margin: [8, 24, 16][index] })),
  ],
  [
    'running total',
    {
      window: [{ op: 'cumsum', field: 'Rate', as: 'Running' }],
      sort: [{ field: 'Date' }],
      groupby: ['Region'],
    },
    'running total of Rate by Region',
    rows.map((row, index) => ({ ...row, Running: [10, 40, 20][index] })),
  ],
  [
    'framed rolling mean',
    {
      window: [{ op: 'mean', field: 'Rate', as: 'Rolling' }],
      sort: [{ field: 'Date' }],
      frame: [-1, 0],
    },
    '2-row rolling mean of Rate',
    rows.map((row, index) => ({ ...row, Rolling: [10, 20, 25][index] })),
  ],
  [
    'joinaggregate',
    { joinaggregate: [{ op: 'sum', field: 'Rate', as: 'Total' }], groupby: ['Region'] },
    'sum of Rate by Region',
    rows.map((row, index) => ({ ...row, Total: [40, 40, 20][index] })),
  ],
  [
    'bin',
    { bin: { step: 10, extent: [0, 40], nice: false }, field: 'Rate', as: ['Start', 'End'] },
    'Rate in bins of 10',
    rows.map((row) => ({ ...row, Start: row.Rate, End: row.Rate + 10 })),
  ],
])('adds %s with its whole recipe, rows and undo label', (_kind, transform, text, data) => {
  const before = structuredClone(table);
  expectDerived(
    table,
    transform,
    [{ id: 'phase-3-id', owner: 'data', kind: 'derive', transform }],
    data,
    `Add the step “Derived: ${text}”`,
  );
  expect(table).toEqual(before);
});

it('calculates a share from an earlier joinaggregate output', () => {
  const total: RecipeStep = {
    id: 'total',
    owner: 'data',
    kind: 'derive',
    transform: { joinaggregate: [{ op: 'sum', field: 'Rate', as: 'Total' }], groupby: ['Region'] },
  };
  const start = prepareProject(table, [total]);
  const transform: DeriveTransform = {
    calculate: { op: '/', field: 'Rate', field2: 'Total' },
    as: 'Share',
  };
  expectDerived(
    start,
    transform,
    [total, { id: 'phase-3-id', owner: 'data', kind: 'derive', transform }],
    rows.map((row, index) => ({
      ...row,
      Total: [40, 40, 20][index],
      Share: [0.25, 0.75, 1][index],
    })),
    'Add the step “Derived: Share = Rate ÷ Total”',
  );
});

it('appends after a tail sort so its running total uses the sorted rows', () => {
  const start = prepareProject(table, [first, sorted]);
  const transform: DeriveTransform = {
    window: [{ op: 'cumsum', field: 'Margin', as: 'Running' }],
    sort: [],
  };
  expectDerived(
    start,
    transform,
    [first, sorted, { id: 'phase-3-id', owner: 'data', kind: 'derive', transform }],
    [
      { ...rows[1], Margin: 24, Running: 24 },
      { ...rows[2], Margin: 16, Running: 40 },
      { ...rows[0], Margin: 8, Running: 48 },
    ],
    'Add the step “Derived: running total of Margin”',
  );
});

it('edits the transform in place with the same id and recalculates later steps', () => {
  const start = prepareProject(table, [first, sorted]);
  const transform: DeriveTransform = {
    calculate: { op: '-', field: 'Cost', field2: 'Rate' },
    as: 'Margin',
  };
  expectDerived(
    start,
    transform,
    [{ ...first, transform }, sorted],
    [
      { ...rows[0], Margin: -8 },
      { ...rows[2], Margin: -16 },
      { ...rows[1], Margin: -24 },
    ],
    'Edit the step “Derived: Margin = Cost − Rate”',
    { id: 'first' },
  );
});

it('keeps a chart encoding that reads the edited derived column', () => {
  const prepared = prepareProject(table, [first]);
  const chosen = run(prepared, 'chartType.choose', {
    type: 'line',
    assignment: { labels: ['Date'], values: ['Margin'] },
  });
  if (!chosen.ok) throw new Error(chosen.message);
  const transform: DeriveTransform = {
    calculate: { op: '+', field: 'Rate', value: 1 },
    as: 'Margin',
  };
  const result = expectDerived(
    chosen.project,
    transform,
    [{ ...first, transform }],
    rows.map((row) => ({ ...row, Margin: row.Rate + 1 })),
    'Edit the step “Derived: Margin = Rate + 1”',
    { id: 'first' },
  );
  expect(chartOf(result.spec)?.encoding.y).toEqual({
    field: 'Margin',
    type: 'quantitative',
  });
});

it.each([
  ['gone', table],
  ['sort', prepareProject(table, [first, sorted])],
])('refuses id %s when it does not name a derive step', (id, start) => {
  const input = { id, transform: calculation };
  expect(() =>
    operations['recipe.derive'].run(start, input, { now: () => 0, newId: () => 'unused' }),
  ).toThrow(new OperationRefusedError(`There is no derived step “${id}” in the recipe.`));
  const result = run(start, 'recipe.derive', input);
  expect(result.ok ? undefined : result.cause).toBeInstanceOf(OperationRefusedError);
  expect(result).toEqual({
    ok: false,
    reason: 'refused',
    message: `There is no derived step “${id}” in the recipe.`,
  });
});

it('refuses reading a hidden column before preparation even when the output name is taken', () => {
  const chart = after(table, 'chartType.choose', {
    type: 'line',
    assignment: { labels: ['Date'], values: ['Cost'] },
  });
  const start = after(chart, 'data.setColumnHidden', { column: 'Rate', hidden: true });
  const input = { transform: { calculate: { op: '+', field: 'Rate', value: 1 }, as: 'Cost' } };
  const message = 'Rate is hidden. Show it before deriving from it.';
  expect(() =>
    operations['recipe.derive'].run(start, input, { now: () => 0, newId: () => 'unused' }),
  ).toThrow(new OperationRefusedError(message));
  const result = run(start, 'recipe.derive', input);
  expect(result.ok ? undefined : result.cause).toBeInstanceOf(OperationRefusedError);
  expect(result).toEqual({ ok: false, reason: 'refused', message });
});

it.each<[DeriveTransform, string]>([
  [
    { calculate: { op: '+', field: 'Missing', value: 1 }, as: 'More' },
    'Missing is missing. Derived steps read only columns that exist at their place in the recipe.',
  ],
  [{ ...calculation, as: 'Rate' }, 'Rate is already a column. Choose another name.'],
  [
    { bin: true, field: 'Rate', as: ['Bound', 'Bound'] },
    'Bound is already a column. Choose another name.',
  ],
  [
    { calculate: { op: 'abs', field: 'Region' }, as: 'More' },
    'Region must be a number column for this derived step.',
  ],
  [
    { downsample: { points: 3, x: 'Region', y: 'Rate' } },
    'Region must be a number or date column for this derived step.',
  ],
])('surfaces preparation refusal for %j without replacing its sentence', (transform, message) => {
  expect(() =>
    operations['recipe.derive'].run(table, { transform }, { now: () => 0, newId: () => 'unused' }),
  ).toThrow(new ProjectFormatError(message));
  const result = run(table, 'recipe.derive', { transform });
  expect(result.ok ? undefined : result.cause).toBeInstanceOf(ProjectFormatError);
  expect(result).toEqual({
    ok: false,
    reason: 'refused',
    message,
  });
});

it.each<[unknown, string]>([
  [null, '“input” must be an object.'],
  [{ id: 4, transform: calculation }, '“id” must be text.'],
  [{ transform: null }, '“transform” must be an object.'],
  [{}, '“transform” must be an object.'],
  [
    { transform: { calculate: { op: '+', field: 'Rate', value: 'two' }, as: 'More' } },
    '“transform.calculate.value” must be a finite number.',
  ],
  [
    { transform: { filter: { field: 'Rate', gt: 0 } } },
    '“transform” has unsupported transform key “filter”. Allowed keys: calculate, window, joinaggregate, bin, downsample.',
  ],
  [{ transform: calculation, owner: 'columns' }, '“owner” is not supported; received "columns".'],
])('refuses malformed input %j with its exact input error', (input, message) => {
  expect(() => operations['recipe.derive'].parse(input)).toThrow(new OperationInputError(message));
  const result = run(table, 'recipe.derive', input);
  expect(result.ok ? undefined : result.cause).toBeInstanceOf(OperationInputError);
  expect(result).toEqual({ ok: false, reason: 'input', message });
});

it('parses only the optional id and the supported transform', () => {
  expect(operations['recipe.derive'].parse({ id: '', transform: calculation })).toEqual({
    id: '',
    transform: calculation,
  });
  expect(operations['recipe.derive'].parse({ transform: calculation })).toEqual({
    transform: calculation,
  });
});

it('allows an unread hidden column and a similar untaken output name', () => {
  const chart = after(table, 'chartType.choose', {
    type: 'line',
    assignment: { labels: ['Date'], values: ['Rate'] },
  });
  const start = after(chart, 'data.setColumnHidden', { column: 'Cost', hidden: true });
  const transform: DeriveTransform = {
    calculate: { op: '+', field: 'Rate', value: 1 },
    as: 'Rates',
  };
  expectDerived(
    start,
    transform,
    [{ id: 'phase-3-id', owner: 'data', kind: 'derive', transform }],
    start.spec.data.map((row) => ({ ...row, Rates: Number(row.Rate) + 1 })),
    'Add the step “Derived: Rates = Rate + 1”',
  );
});

it.each<[string, boolean, DeriveTransform, string]>([
  [
    'new numeric read',
    false,
    { calculate: { op: 'abs', field: 'Region' }, as: 'More' },
    'Region must be a number column for this derived step.',
  ],
  [
    'new taken name',
    false,
    { calculate: { op: 'abs', field: 'Rate' }, as: 'Rate' },
    'Rate is already a column. Choose another name.',
  ],
  [
    'edited numeric read',
    true,
    { calculate: { op: 'abs', field: 'Region' }, as: 'More' },
    'Region must be a number column for this derived step.',
  ],
  [
    'edited taken name',
    true,
    { calculate: { op: 'abs', field: 'Rate' }, as: 'Rate' },
    'Rate is already a column. Choose another name.',
  ],
])('checks the %s while a held derive step lacks Cost', (_name, edit, transform, message) => {
  const start = brokenDeriveChart(edit);
  const result = run(start, 'recipe.derive', { transform, ...(edit ? { id: 'later' } : {}) });
  expect(result.ok ? undefined : result.cause).toBeInstanceOf(ProjectFormatError);
  expect(result).toEqual({ ok: false, reason: 'refused', message });
});

it('records a valid derive beside a held broken step and keeps last good rows', () => {
  const start = brokenDeriveChart();
  const transform: DeriveTransform = { calculate: { op: 'abs', field: 'Rate' }, as: 'More' };
  expectDerived(
    start,
    transform,
    [...start.recipe, { id: 'phase-3-id', owner: 'data', kind: 'derive', transform }],
    rows.map(({ Cost: _cost, ...row }, index) => ({ ...row, Margin: [8, 24, 16][index] })),
    'Add the step “Derived: More = abs(Rate)”',
  );
});
