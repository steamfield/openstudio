/** Which linked columns take the year reading and which keep the author's data. */
import { expect, it } from 'vitest';
import { tableSpec } from '../../test/generate/tables-custom';
import { newProject } from '../project';
import { withLinkedYears } from './linked-years';

it('reads sparse years and placeholders in both copies of the table', () => {
  const spec = tableSpec(
    [
      { sales: 3 },
      { year: 1000, FY: ' 2020 ', sales: 4 },
      { year: ' n/a ', FY: 2999, sales: 5 },
      { year: null, sales: 6 },
    ],
    {
      fields: { year: { label: 'Start' }, sales: { type: 'number' } },
      columns: [{ key: 'year', format: '%Y', total: false }, { key: 'sales' }],
    },
  );
  const original = newProject(spec);
  const before = structuredClone(original);
  const data = [
    { sales: 3 },
    { year: '1000', FY: '2020', sales: 4 },
    { year: null, FY: '2999', sales: 5 },
    { year: null, sales: 6 },
  ];
  const fields = {
    year: { label: 'Start', type: 'date' },
    FY: { type: 'date' },
    sales: { type: 'number' },
  };

  expect(withLinkedYears(original)).toStrictEqual({
    ...before,
    spec: { ...before.spec, data, fields },
    source: data,
    sourceFields: fields,
    columns: {
      year: { format: { type: 'date', date: 'YYYY' }, importedAs: 'year' },
      FY: { format: { type: 'date', date: 'YYYY' }, importedAs: 'FY' },
    },
  });
  expect(original).toStrictEqual(before);
});

it.each([
  ['a non-year number', 3000],
  ['an array', [2022]],
  ['an object', { toString: '2022' }],
  ['a boolean', true],
  ['NaN', Number.NaN],
] as const)('leaves the entire year column alone when one cell holds %s', (_, value) => {
  const project = newProject(tableSpec([{ year: 2020 }, { year: value }, { year: 2021 }]));
  expect(withLinkedYears(project)).toBe(project);
});

it('leaves other headings, other date patterns and empty columns alone', () => {
  const project = newProject(tableSpec([{ amount: 2020, date: '2020-01', year: 'n/a' }]));
  expect(withLinkedYears(project)).toBe(project);
});

it('keeps every column whose author said what it holds', () => {
  const spec = tableSpec(
    [
      {
        year: 2020,
        'id year': 2020,
        'row year': 2020,
        'percent year': 2020,
        'response time': 1200,
        'wait time': 1500,
      },
    ],
    {
      rowKey: 'row year',
      fields: {
        year: { type: 'number' },
        'id year': { role: 'identity' },
        'percent year': { representation: 'percent' },
        'response time': { unit: 'ms' },
        'wait time': { measure: 'latency' },
      },
    },
  );
  const project = newProject(spec);
  expect(withLinkedYears(project)).toBe(project);
});

it.each([
  { heatmap: {} },
  { bar: {} },
  { sparkline: {} },
  { total: true },
  { format: ',.0f' },
  { delta: true },
  { type: 'quantitative' },
] as const)('keeps the year numeric when the column specifies %j', (display) => {
  const spec = tableSpec([{ year: 2020 }], { columns: [{ key: 'year', ...display }] });
  const project = newProject(spec);
  expect(withLinkedYears(project)).toBe(project);
});

it('leaves a table with an authored transform alone', () => {
  const spec = {
    ...tableSpec([{ year: 2020 }]),
    transform: [{ filter: { field: 'year', gt: 2019 } }],
  };
  const project = newProject(spec);
  expect(withLinkedYears(project)).toBe(project);
});
