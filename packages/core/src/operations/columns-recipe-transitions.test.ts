/** Recipe transitions and facet boundaries through the public Columns operations. */
import { describe, expect, it } from 'vitest';
import { run } from '../../test/fixtures/operation-assertions';
import { pastedProject } from '../../test/generate/projects';
import { dataTable } from '../../test/generate/tables-custom';
import { readAssignment } from '../chart-types/assign';
import { encodingRows } from '../composition';
import { newProject, type StudioProject } from '../project';
import { chartOf } from '../spec-kind';

function wideChart(type: 'line' | 'donut' = 'line'): StudioProject {
  const table = pastedProject(
    dataTable([
      { Region: 'West', Sales: '10', Profit: '2' },
      { Region: 'East', Sales: '20', Profit: '3' },
    ]),
  );
  const chosen = run(table, 'chartType.choose', {
    type,
    assignment: { labels: ['Region'], values: ['Sales'] },
  });
  if (!chosen.ok) throw new Error(chosen.message);
  return chosen.project;
}

function severalValues(project = wideChart()): StudioProject {
  const stacked = run(project, 'columns.set', { role: 'values', columns: ['Sales', 'Profit'] });
  if (!stacked.ok) throw new Error(stacked.message);
  return stacked.project;
}

function calculatedChart(): StudioProject {
  const chart = chartOf(wideChart().spec);
  if (!chart) throw new Error('Expected a Line');
  return newProject({
    ...chart,
    data: chart.data.map((row) => ({ ...row, Base: 100 })),
    transform: [
      { calculate: { op: '*', field: 'Base', value: 2 }, as: 'Value' },
      { calculate: { op: '*', field: 'Base', value: 3 }, as: 'Series' },
    ],
  });
}

describe('Columns recipe transitions', () => {
  it('keeps accessibility and fitting notes while dropping a note outside the new Labels', () => {
    const table = pastedProject(
      dataTable([
        { region: 'West', area: 'West', sales: '2' },
        { region: 'East', area: 'North', sales: '3' },
      ]),
    );
    const bar = run(table, 'chartType.choose', {
      type: 'bar',
      assignment: { labels: ['region'], values: ['sales'] },
    });
    if (!bar.ok) throw new Error(bar.message);
    const accessible = run(bar.project, 'document.replaceSpec', {
      spec: { ...bar.project.spec, a11y: { description: 'Regional sales' } },
    });
    if (!accessible.ok) throw new Error(accessible.message);
    const present = run(accessible.project, 'annotation.add', {
      draft: { kind: 'refline', axis: 'y', x: '', y: 'West', text: 'Present' },
    });
    if (!present.ok) throw new Error(present.message);
    const missing = run(present.project, 'annotation.add', {
      draft: { kind: 'refline', axis: 'y', x: '', y: 'East', text: 'Missing' },
    });
    if (!missing.ok) throw new Error(missing.message);
    const notes = chartOf(missing.project.spec)?.annotations;
    expect(notes?.map((note) => note.type === 'refline' && note.label)).toEqual([
      'Present',
      'Missing',
    ]);
    const chosen = run(missing.project, 'columns.set', { role: 'labels', columns: ['area'] });
    if (!chosen.ok) throw new Error(chosen.message);
    expect(chosen.label).toBe('Use area as labels');
    expect(chosen.notice).toBe('Removes the note “Missing”.');
    expect(readAssignment(chosen.project.spec)).toEqual({ labels: ['area'], values: ['sales'] });
    expect(chartOf(chosen.project.spec)?.a11y).toEqual({ description: 'Regional sales' });
    expect(chartOf(chosen.project.spec)?.annotations).toEqual([notes?.[0]]);
  });

  it('reserves authored output headings so calculations cannot overwrite folded measurements', () => {
    const stacked = severalValues(calculatedChart());
    expect(stacked.recipe).toEqual([
      {
        id: 'phase-3-id',
        kind: 'stack',
        owner: 'columns',
        columns: ['Sales', 'Profit'],
        key: 'Series 2',
        value: 'Value 2',
      },
    ]);
    expect(encodingRows(stacked.spec).map((row) => [row['Series 2'], row['Value 2']])).toEqual([
      ['Sales', 10],
      ['Profit', 2],
      ['Sales', 20],
      ['Profit', 3],
    ]);
  });

  it('folds calculated columns among several Values after their calculations', () => {
    const project = calculatedChart();
    const before = structuredClone(project);
    const chosen = run(project, 'columns.set', {
      role: 'values',
      columns: ['Sales', 'Value', 'Series'],
    });
    if (!chosen.ok) throw new Error(chosen.message);
    expect(chosen.label).toBe('Show Sales, Value and Series as values');
    expect(chosen.project.recipe).toEqual([]);
    expect(chartOf(chosen.project.spec)?.transform).toEqual([
      ...(chartOf(project.spec)?.transform ?? []),
      { fold: ['Sales', 'Value', 'Series'], as: ['Series 2', 'Value 2'] },
    ]);
    expect(readAssignment(chosen.project.spec, chosen.project.recipe)).toEqual({
      labels: ['Region'],
      values: ['Sales', 'Value', 'Series'],
    });
    expect(
      encodingRows(chosen.project.spec).map((row) => [row['Series 2'], row['Value 2']]),
    ).toEqual([
      ['Sales', 10],
      ['Value', 200],
      ['Series', 300],
      ['Sales', 20],
      ['Value', 200],
      ['Series', 300],
    ]);
    expect(project).toEqual(before);
  });

  it('allows one calculated Value on its own', () => {
    const chosen = run(calculatedChart(), 'columns.set', { role: 'values', columns: ['Value'] });
    if (!chosen.ok) throw new Error(chosen.message);
    expect(chosen.project.recipe).toEqual([]);
    expect(readAssignment(chosen.project.spec)).toEqual({ labels: ['Region'], values: ['Value'] });
    expect(encodingRows(chosen.project.spec).map((row) => [row.Region, row.Value])).toEqual([
      ['West', 200],
      ['East', 200],
    ]);
  });

  it('drops small multiples when the chosen type has no small multiples control', () => {
    const faceted = run(severalValues(), 'columns.setSmallMultiples', { on: true });
    if (!faceted.ok) throw new Error(faceted.message);
    expect(chartOf(faceted.project.spec)?.encoding.facet).toEqual({
      field: 'Series',
      type: 'nominal',
    });
    const chosen = run(faceted.project, 'chartType.choose', { type: 'stacked-column' });
    if (!chosen.ok) throw new Error(chosen.message);
    expect(chosen.project.chartType).toBe('stacked-column');
    expect(chosen.label).toBe('Change chart type to Stacked column');
    expect(chosen.notice).toBe('Removes small multiples by Series.');
    expect(chosen.project.recipe).toEqual(faceted.project.recipe);
    expect(chartOf(chosen.project.spec)?.encoding).toEqual({
      key: { field: '_studioStack', type: 'nominal' },
      x: { field: 'Region', type: 'ordinal' },
      y: { field: 'Value', type: 'quantitative', stack: 'zero' },
      color: { field: 'Series', type: 'nominal' },
    });
  });

  it('keeps summarized Values when an unstacked Group by could separate repeated source labels', () => {
    const table = pastedProject(
      dataTable([
        { Region: 'West', Company: 'A', Sales: '10', Profit: '2' },
        { Region: 'West', Company: 'B', Sales: '20', Profit: '3' },
      ]),
    );
    const stacked = run(table, 'recipe.stack', {
      owner: 'columns',
      columns: ['Sales', 'Profit'],
      key: 'Series',
      value: 'Value',
    });
    if (!stacked.ok) throw new Error(stacked.message);
    const summarized = run(stacked.project, 'data.setSummary', {
      groupby: ['Region', 'Series'],
      field: 'Value',
      op: 'sum',
    });
    if (!summarized.ok) throw new Error(summarized.message);
    const line = run(summarized.project, 'chartType.choose', {
      type: 'line',
      assignment: { labels: ['Region'], values: ['Value'], groupBy: ['Series'] },
    });
    if (!line.ok) throw new Error(line.message);
    const area = run(line.project, 'chartType.choose', { type: 'area' });
    if (!area.ok) throw new Error(area.message);
    expect(area.project.chartType).toBe('area');
    expect(area.project.recipe).toEqual(line.project.recipe);
    expect(area.project.spec.data).toEqual(line.project.spec.data);
    expect(readAssignment(area.project.spec, area.project.recipe)).toEqual({
      labels: ['Region'],
      values: ['Sales', 'Profit'],
    });
    expect(chartOf(area.project.spec)?.encoding).toEqual({
      key: { field: '_studioGroup', type: 'nominal' },
      x: { field: 'Region', type: 'ordinal' },
      y: { field: 'Value', type: 'quantitative', stack: null },
      color: { field: 'Series', type: 'nominal' },
    });
  });

  it('assigns the other former Value to End when switching stacked Values to Range', () => {
    const chosen = run(severalValues(), 'chartType.choose', { type: 'range' });
    if (!chosen.ok) throw new Error(chosen.message);
    expect(chosen.label).toBe('Change chart type to Range plot');
    expect(chosen.project.recipe).toEqual([]);
    expect(chosen.project.spec.data).toEqual(chosen.project.source);
    expect(readAssignment(chosen.project.spec, chosen.project.recipe)).toEqual({
      labels: ['Region'],
      values: ['Sales'],
      end: ['Profit'],
    });
    expect(chartOf(chosen.project.spec)?.encoding).toEqual({
      key: { field: '_rowId', type: 'nominal' },
      y: { field: 'Region', type: 'ordinal' },
      x: { field: 'Sales', type: 'quantitative' },
      x2: { field: 'Profit', type: 'quantitative' },
    });
  });

  it('applies the first suggestion using the columns before the Values stack', () => {
    const chosen = run(severalValues(), 'chartType.applyFirstSuggestion', {});
    if (!chosen.ok) throw new Error(chosen.message);
    expect(chosen.label).toBe('Change chart type to Bar');
    expect(chosen.notice).toBe('Removes Profit from Values.');
    expect(chosen.project.recipe).toEqual([]);
    expect(chosen.project.spec.data).toEqual(chosen.project.source);
    expect(readAssignment(chosen.project.spec, chosen.project.recipe)).toEqual({
      labels: ['Region'],
      values: ['Sales'],
    });
  });

  it('refuses one Value on a type that requires Group by without changing the project', () => {
    const chosen = run(severalValues(), 'chartType.choose', { type: 'stacked-column' });
    if (!chosen.ok) throw new Error(chosen.message);
    const before = structuredClone(chosen.project);
    expect(run(chosen.project, 'columns.set', { role: 'values', columns: ['Sales'] })).toEqual({
      ok: false,
      reason: 'refused',
      message:
        'Stacked column charts need Group by or several Values. Number columns: Sales, Profit.',
    });
    expect(chosen.project).toEqual(before);
  });

  it('switches stacked Values to an unstackable type using the first Value', () => {
    const chosen = run(severalValues(), 'chartType.choose', { type: 'bar' });
    if (!chosen.ok) throw new Error(chosen.message);
    expect(chosen.label).toBe('Change chart type to Bar');
    expect(chosen.notice).toBe('Removes Profit from Values.');
    expect(chosen.project.recipe).toEqual([]);
    expect(chosen.project.spec.data).toEqual(chosen.project.source);
    expect(readAssignment(chosen.project.spec, chosen.project.recipe)).toEqual({
      labels: ['Region'],
      values: ['Sales'],
    });
    expect(chartOf(chosen.project.spec)?.encoding).toEqual({
      key: { field: '_rowId', type: 'nominal' },
      y: { field: 'Region', type: 'ordinal' },
      x: { field: 'Sales', type: 'quantitative' },
    });
  });

  it('removes a generated stack identity when the source has no row key', () => {
    // Keep the imported channels and metadata that this test reads.
    const original = newProject({
      mark: 'line',
      encoding: {
        x: { field: 'Region', type: 'ordinal' },
        y: { field: 'Sales', type: 'quantitative' },
      },
      data: dataTable([
        { Region: 'West', Sales: 10, Profit: 2 },
        { Region: 'East', Sales: 20, Profit: 3 },
      ]).rows,
    });
    const single = run(severalValues(original), 'columns.set', {
      role: 'values',
      columns: ['Sales'],
    });
    if (!single.ok) throw new Error(single.message);
    expect(single.project.recipe).toEqual([]);
    expect(single.project.spec.data).toEqual(original.source);
    expect(chartOf(single.project.spec)?.encoding).toEqual(chartOf(original.spec)?.encoding);
  });

  it('keeps the plain reading when a Line stack matches only its facet', () => {
    const spec = chartOf(severalValues().spec);
    if (!spec) throw new Error('Expected a Line');
    const chart = { ...spec };
    chart.encoding = { ...spec.encoding, color: { field: 'Region', type: 'nominal' } };
    chart.encoding.facet = { field: 'Series', type: 'nominal' };
    expect(readAssignment(chart, severalValues().recipe)).toEqual({
      labels: ['Region'],
      values: ['Value'],
    });
  });

  it('keeps a Donut faceted and refuses combining repeated slice labels', () => {
    const donut = severalValues(wideChart('donut'));
    expect(donut.chartType).toBe('donut');
    expect(readAssignment(donut.spec, donut.recipe)).toEqual({
      labels: ['Region'],
      values: ['Sales', 'Profit'],
    });
    expect(chartOf(donut.spec)?.encoding).toEqual({
      key: { field: '_studioStack', type: 'nominal' },
      color: { field: 'Region', type: 'nominal' },
      theta: { field: 'Value', type: 'quantitative' },
      facet: { field: 'Series', type: 'nominal' },
    });
    expect(run(donut, 'columns.setSmallMultiples', { on: false })).toEqual({
      ok: false,
      reason: 'refused',
      message: '2 categories repeat. Sum them, average them, or show a table.',
    });
  });
});
