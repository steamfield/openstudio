/** `mapDataChecks`: other-geography suggestions and object cells in scanned columns. */
import type { DataRow } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { dataTable } from '../../test/generate/tables-custom';
import { mapDataChecks } from './data-checks';
import { usCountiesChecked, usStatesChecked } from './data-checks.test-support';

describe('mapDataChecks', () => {
  it('other-geography stays quiet when neither set matches a row', () => {
    const issues = mapDataChecks({
      rows: dataTable([
        { Place: 'Narnia', Rate: 10 },
        { Place: 'Gotham', Rate: 20 },
      ]).rows,
      fields: { Place: 'text', Rate: 'number' },
      kind: 'choropleth',
      geography: usStatesChecked,
      others: [{ id: 'us-counties', name: 'US counties', index: usCountiesChecked.index }],
    });
    expect(issues.map(({ code }) => code)).toEqual(['no-place-column']);
  });
});

describe('mapDataChecks', () => {
  it('other-geography names no set whose own place column it would not suggest', () => {
    // Half the rows are states: as many as the picker's list needs to show "None match" for US
    // states, so the notice must not recommend it either.
    const issues = mapDataChecks({
      rows: ['Texas', 'Ohio', 'Utah', 'Narnia', 'Gotham', 'Oz'].map((Place, position) => ({
        Place,
        Rate: position,
      })),
      fields: { Place: 'text', Rate: 'number' },
      kind: 'choropleth',
      geography: usCountiesChecked,
      others: [{ id: 'us-states', name: 'US states', index: usStatesChecked.index }],
    });
    expect(issues.map(({ code }) => code)).toEqual(['no-place-column']);
  });
});

describe('mapDataChecks', () => {
  it('an object cell in a column scanned for places is no place, and the checks still run', () => {
    const issues = mapDataChecks({
      rows: [
        { State: 'Texas', Detail: JSON.parse('{"toString": 1}'), Rate: 1 },
        { State: 'Ohio', Detail: [['Utah']], Rate: 2 },
        { State: 'Utah', Detail: 'Ohio', Rate: 3 },
      ] as DataRow[],
      fields: { State: 'text', Detail: 'text', Rate: 'number' },
      kind: 'choropleth',
      geography: usStatesChecked,
      measure: 'Rate',
      midpoint: 9,
    });
    expect(issues).toEqual([
      {
        code: 'midpoint-outside-data',
        severity: 'warns',
        message:
          'The midpoint 9 is above every Rate value (1 to 3). Use the median, or a midpoint in that range.',
        columns: ['Rate'],
        fixes: [{ kind: 'use-median', column: 'Rate' }],
      },
    ]);
  });
});

describe('mapDataChecks', () => {
  it('object cells in the measure and beside the matched places do not throw', () => {
    const issues = mapDataChecks({
      // CSV would turn these cell values into strings.
      rows: [
        { State: 'Texas', Note: { toString: 1 }, Rate: { toString: 1 } },
        { State: 'Texas', Note: { toString: 2 }, Rate: '4.2%' },
        { State: 'Ohio', Note: { toString: 1 }, Rate: '3.1%' },
        { State: 'Ohio', Note: { toString: 2 }, Rate: '2.2%' },
      ] as unknown as DataRow[],
      fields: { State: 'text', Note: 'text', Rate: 'text' },
      kind: 'choropleth',
      geography: usStatesChecked,
      match: { columns: ['State'] },
      measure: 'Rate',
      midpoint: 5,
    });
    expect(issues).toEqual([
      {
        code: 'several-rows-per-place',
        severity: 'warns',
        message: 'Each place has several rows, one for each Note. Keep one Note or combine them.',
        columns: ['State', 'Note'],
        fixes: [
          { kind: 'keep-one-value', column: 'Note' },
          { kind: 'combine-rows', column: 'Note', summary: 'sum' },
          { kind: 'combine-rows', column: 'Note', summary: 'mean' },
        ],
      },
      {
        code: 'value-is-text',
        severity: 'blocks',
        message:
          'Rate is read as text, with cells like “{"toString":1}”. Read it as a number to color by it.',
        columns: ['Rate'],
        fixes: [{ kind: 'go-to-data', column: 'Rate' }],
      },
    ]);
  });
});
