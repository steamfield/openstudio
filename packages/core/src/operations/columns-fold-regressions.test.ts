/** Rename and source identity boundaries found while reviewing calculated Values. */
import { expect, it } from 'vitest';
import { run } from '../../test/fixtures/operation-assertions';
import { readAssignment } from '../chart-types/assign';
import { encodingRows } from '../composition';
import { newProject, type StudioProject } from '../project';
import { chartOf } from '../spec-kind';

function calculatedChart(): StudioProject {
  return newProject({
    mark: 'line',
    data: [
      { Region: 'West', Sales: 10, Profit: 2 },
      { Region: 'East', Sales: 20, Profit: 3 },
    ],
    transform: [
      { calculate: { op: '*', field: 'Sales', value: 0.2 }, as: 'Margin' },
      { calculate: { op: '*', field: 'Sales', value: 2 }, as: 'Series' },
      { calculate: { op: '*', field: 'Sales', value: 3 }, as: 'Value' },
    ],
    encoding: {
      x: { field: 'Region', type: 'ordinal' },
      y: { field: 'Sales', type: 'quantitative' },
    },
  });
}

function succeeded(edit: ReturnType<typeof run>) {
  if (!edit.ok) throw new Error(edit.message);
  return edit;
}

function values(project = calculatedChart(), columns = ['Sales', 'Margin']) {
  return succeeded(run(project, 'columns.set', { role: 'values', columns })).project;
}

it('renames source Values in a Columns fold and its preceding calculations', () => {
  const renamed = succeeded(
    run(values(), 'data.renameColumn', { column: 'Sales', name: 'Revenue' }),
  ).project;
  expect(readAssignment(renamed.spec, renamed.recipe)).toEqual({
    labels: ['Region'],
    values: ['Revenue', 'Margin'],
  });
  expect(chartOf(renamed.spec)?.transform).toEqual([
    { calculate: { op: '*', field: 'Revenue', value: 0.2 }, as: 'Margin' },
    { calculate: { op: '*', field: 'Revenue', value: 2 }, as: 'Series' },
    { calculate: { op: '*', field: 'Revenue', value: 3 }, as: 'Value' },
    { fold: ['Revenue', 'Margin'], as: ['Series 2', 'Value 2'] },
  ]);
  expect(encodingRows(renamed.spec).map((row) => [row['Series 2'], row['Value 2']])).toEqual([
    ['Revenue', 10],
    ['Margin', 2],
    ['Revenue', 20],
    ['Margin', 4],
  ]);
});

it('keeps source identity through folding, Data edits, small multiples and one Value', () => {
  const chart = chartOf(calculatedChart().spec)!;
  const keyed = newProject({
    ...chart,
    mark: 'line',
    data: chart.data.map((row, index) => ({ ...row, ID: index })),
    encoding: {
      x: { field: 'Region', type: 'ordinal' },
      y: { field: 'Sales', type: 'quantitative' },
      key: { field: 'ID', type: 'nominal' },
    },
  });
  const folded = values(keyed);
  expect(folded.sourceKey).toBe('ID');
  expect(chartOf(folded.spec)?.encoding.key).toBeUndefined();
  const edited = succeeded(
    run(folded, 'data.setCells', { start: { row: 0, column: 'Sales' }, cells: [['30']] }),
  ).project;
  expect(edited.sourceKey).toBe('ID');
  expect(chartOf(edited.spec)?.encoding.key).toBeUndefined();
  const split = succeeded(run(edited, 'columns.setSmallMultiples', { on: true })).project;
  expect(split.sourceKey).toBe('ID');
  const single = values(split, ['Margin']);
  expect(single.sourceKey).toBe('ID');
  expect(chartOf(single.spec)?.encoding.key).toEqual({ field: 'ID', type: 'nominal' });
  expect(single.source).toEqual(edited.source);
});

it('renames authored fold inputs without renaming their output headings', () => {
  const chart = chartOf(calculatedChart().spec)!;
  const imported = newProject({
    ...chart,
    mark: 'line',
    transform: [
      { fold: ['Sales', 'Profit'], as: ['Sales', 'Value'] },
      { aggregate: [{ field: 'Value', op: 'sum', as: 'Total' }], groupby: ['Region'] },
    ],
    encoding: {
      x: { field: 'Region', type: 'ordinal' },
      y: { field: 'Total', type: 'quantitative' },
    },
  });
  const renamed = succeeded(
    run(imported, 'data.renameColumn', { column: 'Sales', name: 'Revenue' }),
  ).project;
  expect(chartOf(renamed.spec)?.transform).toEqual([
    { fold: ['Revenue', 'Profit'], as: ['Sales', 'Value'] },
    { aggregate: [{ field: 'Value', op: 'sum', as: 'Total' }], groupby: ['Region'] },
  ]);
  expect(encodingRows(renamed.spec)).toEqual([
    { Region: 'West', Total: 12 },
    { Region: 'East', Total: 23 },
  ]);
});
