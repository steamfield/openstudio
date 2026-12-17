/** Columns operations with several Values columns. */
import { describe, expect, it } from 'vitest';
import { applyOk, run } from '../../test/fixtures/operation-assertions';
import { readAssignment } from '../chart-types/assign';
import { newChartFromText } from '../new-chart';
import { runRecipe } from '../recipe/run';
import { applyOperation } from './apply';
import {
  companies,
  encoding,
  stackedLine,
  stackedPie,
  wideCsv,
  wideLine,
} from './columns.test-support';

describe('Several Values', () => {
  it('writes one Columns-owned stack in the given order and rebuilds with Series as Group by', () => {
    const project = wideLine();
    const result = run(project, 'columns.set', { role: 'values', columns: companies });
    if (!result.ok) throw new Error(result.message);
    expect(result.label).toBe('Show Apple, Microsoft, Alphabet, Amazon and Meta as values');
    expect(result.project.recipe).toEqual([
      {
        id: 'phase-3-id',
        owner: 'columns',
        kind: 'stack',
        columns: companies,
        key: 'Series',
        value: 'Value',
      },
    ]);
    expect(encoding(result.project)).toEqual({
      key: { field: '_studioStack', type: 'nominal' },
      x: { field: 'Year', type: 'temporal' },
      y: { field: 'Value', type: 'quantitative' },
      color: { field: 'Series', type: 'nominal' },
    });
    expect(result.project.spec.data).toEqual(
      runRecipe(project.source, result.project.recipe, project.sourceKey),
    );
  });

  it.each([
    ['Series', 'Series 2', 'Value'],
    ['Value', 'Series', 'Value 2'],
    ['Series,Value', 'Series 2', 'Value 2'],
    ['Series,Series 2,Value,Value 2', 'Series 3', 'Value 3'],
  ])('avoids source headings %s for the stack key and value', (headings, key, value) => {
    const extras = headings.split(',');
    const csv = `Year,Apple,Microsoft,${headings}\n2023,1,2,${extras.map(() => '10').join(',')}\n2024,2,3,${extras.map(() => '11').join(',')}`;
    const result = run(wideLine(csv), 'columns.set', {
      role: 'values',
      columns: ['Apple', 'Microsoft'],
    });
    if (!result.ok) throw new Error(result.message);
    expect(result.project.recipe).toEqual([
      {
        id: 'phase-3-id',
        owner: 'columns',
        kind: 'stack',
        columns: ['Apple', 'Microsoft'],
        key,
        value,
      },
    ]);
    expect(encoding(result.project)).toEqual({
      key: { field: '_studioStack', type: 'nominal' },
      x: { field: 'Year', type: 'temporal' },
      y: { field: value, type: 'quantitative' },
      color: { field: key, type: 'nominal' },
    });
  });

  it('back to one Value removes the step and the Group by', () => {
    const result = run(stackedLine(), 'columns.set', { role: 'values', columns: ['Apple'] });
    if (!result.ok) throw new Error(result.message);
    expect(result.project.recipe).toEqual([]);
    expect(encoding(result.project)).toEqual(encoding(wideLine()));
    expect(result.project.spec.data).toEqual(result.project.source);
  });

  it('changing the set replaces the step in place', () => {
    const project = stackedLine();
    const result = applyOperation(
      project,
      { name: 'columns.set', input: { role: 'values', columns: ['Meta', 'Apple'] } },
      { now: () => 0, newId: () => 'replacement-id' },
    );
    if (!result.ok) throw new Error(result.message);
    expect(result.project.recipe).toEqual([
      {
        id: 'phase-3-id',
        owner: 'columns',
        kind: 'stack',
        columns: ['Meta', 'Apple'],
        key: 'Series',
        value: 'Value',
      },
    ]);
    expect(encoding(result.project)).toEqual(encoding(project));
    expect(result.project.spec.data).toEqual(
      runRecipe(project.source, result.project.recipe, project.sourceKey),
    );
    expect(result.label).toBe('Show Meta and Apple as values');
  });

  it('inserts the Columns stack after an existing Data sort', () => {
    const sorted = applyOperation(
      wideLine(),
      { name: 'recipe.setSort', input: { by: [{ column: 'Year', direction: 'ascending' }] } },
      { now: () => 0, newId: () => 'sort-id' },
    );
    if (!sorted.ok) throw new Error(sorted.message);
    const result = run(sorted.project, 'columns.set', { role: 'values', columns: companies });
    if (!result.ok) throw new Error(result.message);
    expect(result.project.recipe).toEqual([
      {
        id: 'sort-id',
        owner: 'data',
        kind: 'sort',
        by: [{ column: 'Year', direction: 'ascending' }],
      },
      {
        id: 'phase-3-id',
        owner: 'columns',
        kind: 'stack',
        columns: companies,
        key: 'Series',
        value: 'Value',
      },
    ]);
    expect(encoding(result.project)).toEqual({
      key: { field: '_studioStack', type: 'nominal' },
      x: { field: 'Year', type: 'temporal' },
      y: { field: 'Value', type: 'quantitative' },
      color: { field: 'Series', type: 'nominal' },
    });
  });

  it('places the stack after non-summary steps and before a summary when changing the set', () => {
    const sorted = applyOperation(
      wideLine(),
      {
        name: 'recipe.setSort',
        input: {
          by: [{ column: 'Year', direction: 'ascending' }],
        },
      },
      { now: () => 0, newId: () => 'sort-id' },
    );
    if (!sorted.ok) throw new Error(sorted.message);
    const stacked = run(sorted.project, 'columns.set', { role: 'values', columns: companies });
    if (!stacked.ok) throw new Error(`Stack fixture: ${stacked.message}`);
    const summarized = applyOperation(
      stacked.project,
      {
        name: 'data.setSummary',
        input: {
          groupby: ['Year', 'Series'],
          field: 'Value',
          op: 'sum',
        },
      },
      { now: () => 0, newId: () => 'summary-id' },
    );
    if (!summarized.ok) throw new Error(`Summary fixture: ${summarized.message}`);
    const result = run(summarized.project, 'columns.set', {
      role: 'values',
      columns: ['Meta', 'Apple'],
    });
    if (!result.ok) throw new Error(result.message);
    expect(result.project.recipe).toEqual([
      sorted.project.recipe[0],
      {
        id: 'phase-3-id',
        owner: 'columns',
        kind: 'stack',
        columns: ['Meta', 'Apple'],
        key: 'Series',
        value: 'Value',
      },
      summarized.project.recipe[2],
    ]);
    expect(encoding(result.project)).toEqual(encoding(summarized.project));
  });

  it('labels two Values with and', () => {
    const project = wideLine('Year,Apple,Revenue,Profit\n2023,1,2,3\n2024,2,3,4');
    const result = run(project, 'columns.set', { role: 'values', columns: ['Revenue', 'Profit'] });
    if (!result.ok) throw new Error(result.message);
    expect(result.label).toBe('Show Revenue and Profit as values');
  });

  it('refuses a text column as Values', () => {
    expect(
      run(wideLine(), 'columns.set', { role: 'values', columns: ['Apple', 'Region'] }),
    ).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Values takes numeric columns. Region is text.',
    });
  });

  it('refuses several Values with a Group by set', () => {
    const result = run(wideLine(), 'columns.set', { role: 'groupBy', columns: ['Region'] });
    if (!result.ok) throw new Error(result.message);
    expect(run(result.project, 'columns.set', { role: 'values', columns: companies })).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Use several Values or a Group by column, not both.',
    });
  });

  it('refuses a Group by while Values are stacked', () => {
    expect(run(stackedLine(), 'columns.set', { role: 'groupBy', columns: ['Region'] })).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Use several Values or a Group by column, not both.',
    });
  });

  it('Pie with five Values builds', () => {
    const table = newChartFromText(wideCsv);
    const pie = run(table, 'chartType.choose', {
      type: 'pie',
      assignment: { labels: ['Region'], values: ['Apple'] },
    });
    if (!pie.ok) throw new Error(pie.message);
    const result = run(pie.project, 'columns.set', { role: 'values', columns: companies });
    if (!result.ok) throw new Error(result.message);
    expect(result.project.chartType).toBe('pie');
    expect(result.project.recipe).toEqual([
      {
        id: 'phase-3-id',
        owner: 'columns',
        kind: 'stack',
        columns: companies,
        key: 'Series',
        value: 'Value',
      },
    ]);
    expect(readAssignment(result.project.spec, result.project.recipe)).toEqual({
      labels: ['Region'],
      values: companies,
    });
    expect(encoding(result.project)).toEqual({
      key: { field: '_studioStack', type: 'nominal' },
      color: { field: 'Region', type: 'nominal' },
      theta: { field: 'Value', type: 'quantitative' },
      facet: { field: 'Series', type: 'nominal' },
    });
  });

  it('back to one Pie Value removes the stack and facet', () => {
    const result = run(stackedPie(), 'columns.set', { role: 'values', columns: ['Apple'] });
    if (!result.ok) throw new Error(result.message);
    expect(result.project.recipe).toEqual([]);
    expect(encoding(result.project)).toEqual({
      key: { field: '_rowId', type: 'nominal' },
      color: { field: 'Region', type: 'nominal' },
      theta: { field: 'Apple', type: 'quantitative' },
    });
  });

  it('chartType.choose from a stacked Line to Stacked column keeps the five Values', () => {
    const result = run(stackedLine(), 'chartType.choose', { type: 'stacked-column' });
    if (!result.ok) throw new Error(result.message);
    expect(result.project.chartType).toBe('stacked-column');
    expect(result.project.recipe).toEqual([
      {
        id: 'phase-3-id',
        owner: 'columns',
        kind: 'stack',
        columns: companies,
        key: 'Series',
        value: 'Value',
      },
    ]);
    expect(readAssignment(result.project.spec, result.project.recipe)).toEqual({
      labels: ['Year'],
      values: companies,
    });
    expect(encoding(result.project)).toEqual({
      key: { field: '_studioStack', type: 'nominal' },
      x: { field: 'Year', type: 'temporal' },
      y: { field: 'Value', type: 'quantitative', stack: 'zero' },
      color: { field: 'Series', type: 'nominal' },
    });
  });
});

it('uses the shared unit of stacked Values until a differently measured field joins them', () => {
  const line = wideLine('Year,Apple,Microsoft,Share\n2023,$10,$12,80%\n2024,$12,$14,90%');
  const dollars = applyOk(line, 'columns.set', { role: 'values', columns: ['Apple', 'Microsoft'] });
  expect(dollars.label).toBe('Show Apple and Microsoft as values');
  expect(encoding(dollars.project).y).toEqual({
    field: 'Value',
    type: 'quantitative',
    format: 'currency',
  });
  const mixed = applyOk(dollars.project, 'columns.set', {
    role: 'values',
    columns: ['Apple', 'Share'],
  });
  expect(mixed.label).toBe('Show Apple and Share as values');
  expect(encoding(mixed.project).y).toEqual({ field: 'Value', type: 'quantitative' });
  expect(mixed.project.spec.data.map((row) => [row.Series, row.Value])).toEqual([
    ['Apple', 10],
    ['Share', 80],
    ['Apple', 12],
    ['Share', 90],
  ]);
});
