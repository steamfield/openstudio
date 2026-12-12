import type { DataRow } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { dataTable } from '../../test/generate/tables-custom';
import { type SortRecipeStep, sortRows } from './sort';
import type { SortKey } from './types';

/** A sort step over `by`, as the recipe stores it. */
function sortStep(...by: SortKey[]): SortRecipeStep {
  return { id: 'sort', owner: 'data', kind: 'sort', by };
}

/** The `id` of each row, in order, so a case reads as the order it expects. */
function ids(rows: readonly DataRow[]): unknown[] {
  return rows.map((row) => row.id);
}

describe('sortRows: numbers', () => {
  const rows: DataRow[] = dataTable([
    { id: 'nine', value: 9 },
    { id: 'ten', value: 10 },
    { id: 'hundred', value: 100 },
    { id: 'two', value: 2 },
    { id: 'negative', value: -5 },
  ]).rows;

  it('puts the smallest number first, not the one whose digits sort first as text', () => {
    expect(sortRows(rows, sortStep({ column: 'value', direction: 'ascending' }))).toEqual([
      { id: 'negative', value: -5 },
      { id: 'two', value: 2 },
      { id: 'nine', value: 9 },
      { id: 'ten', value: 10 },
      { id: 'hundred', value: 100 },
    ]);
  });

  it('puts the largest number first', () => {
    expect(sortRows(rows, sortStep({ column: 'value', direction: 'descending' }))).toEqual([
      { id: 'hundred', value: 100 },
      { id: 'ten', value: 10 },
      { id: 'nine', value: 9 },
      { id: 'two', value: 2 },
      { id: 'negative', value: -5 },
    ]);
  });
});

describe('sortRows: dates', () => {
  const rows: DataRow[] = dataTable([
    { id: 'march', when: '2020-03' },
    { id: 'year', when: '2019' },
    { id: 'day', when: '2020-03-04' },
    { id: 'january', when: '2020-01' },
  ]).rows;

  it('orders dates by their ISO text, earliest first', () => {
    expect(ids(sortRows(rows, sortStep({ column: 'when', direction: 'ascending' })))).toEqual([
      'year',
      'january',
      'march',
      'day',
    ]);
  });

  it('orders dates latest first', () => {
    expect(ids(sortRows(rows, sortStep({ column: 'when', direction: 'descending' })))).toEqual([
      'day',
      'march',
      'january',
      'year',
    ]);
  });
});

describe('sortRows: text', () => {
  const rows: DataRow[] = dataTable([
    { id: 'zed', name: 'Zed' },
    { id: 'emile', name: 'Émile' },
    { id: 'apple', name: 'apple' },
    { id: 'banana', name: 'Banana' },
  ]).rows;

  it('orders text with localeCompare, so accents and case do not decide it by code point', () => {
    expect(
      sortRows(rows, sortStep({ column: 'name', direction: 'ascending' })).map((row) => row.name),
    ).toEqual(['apple', 'Banana', 'Émile', 'Zed']);
  });

  it('reverses that order for descending', () => {
    expect(
      sortRows(rows, sortStep({ column: 'name', direction: 'descending' })).map((row) => row.name),
    ).toEqual(['Zed', 'Émile', 'Banana', 'apple']);
  });
});

describe('sortRows: empty values', () => {
  // Pasting these cells would change their types or values.
  const rows: DataRow[] = [
    { id: 'none', value: null },
    { id: 'five', value: 5 },
    { id: 'blank', value: '' },
    { id: 'one', value: 1 },
    { id: 'missing' },
    { id: 'zero', value: 0 },
  ];

  it('puts null, empty text and a missing value last when sorting smallest first', () => {
    expect(ids(sortRows(rows, sortStep({ column: 'value', direction: 'ascending' })))).toEqual([
      'zero',
      'one',
      'five',
      'none',
      'blank',
      'missing',
    ]);
  });

  it('still puts them last when sorting largest first', () => {
    expect(ids(sortRows(rows, sortStep({ column: 'value', direction: 'descending' })))).toEqual([
      'five',
      'one',
      'zero',
      'none',
      'blank',
      'missing',
    ]);
  });

  it('puts empty text last in a text column both ways', () => {
    const names: DataRow[] = [
      { id: 'blank', name: '' },
      { id: 'b', name: 'b' },
      { id: 'null', name: null },
      { id: 'a', name: 'a' },
    ];
    expect(ids(sortRows(names, sortStep({ column: 'name', direction: 'ascending' })))).toEqual([
      'a',
      'b',
      'blank',
      'null',
    ]);
    expect(ids(sortRows(names, sortStep({ column: 'name', direction: 'descending' })))).toEqual([
      'b',
      'a',
      'blank',
      'null',
    ]);
  });
});

describe('sortRows: keys and ties', () => {
  const rows: DataRow[] = dataTable([
    { id: 'a', region: 'South', value: 3 },
    { id: 'b', region: 'North', value: 1 },
    { id: 'c', region: 'South', value: 9 },
    { id: 'd', region: 'North', value: 1 },
    { id: 'e', region: 'North', value: 7 },
  ]).rows;

  it('orders by the next key when the first ties, and keeps rows that tie on every key in order', () => {
    const step = sortStep(
      { column: 'region', direction: 'ascending' },
      { column: 'value', direction: 'descending' },
    );
    expect(sortRows(rows, step)).toEqual([
      { id: 'e', region: 'North', value: 7 },
      { id: 'b', region: 'North', value: 1 },
      { id: 'd', region: 'North', value: 1 },
      { id: 'c', region: 'South', value: 9 },
      { id: 'a', region: 'South', value: 3 },
    ]);
  });

  it('leaves the rows it was given in their order', () => {
    const before = rows.map((row) => ({ ...row }));
    sortRows(rows, sortStep({ column: 'value', direction: 'ascending' }));
    expect(rows).toEqual(before);
  });
});
