import { describe, expect, it } from 'vitest';
import { revenueSpec } from '../../samples/patterns';
import { LOADED_SETS } from '../../test/fixtures/map-geographies';
import { applyOk, expectBadInput, expectEdit, run } from '../../test/fixtures/operation-assertions';
import { rates } from '../../test/fixtures/phase-3-projects';
import { pastedProject } from '../../test/generate/projects';
import { dataTable } from '../../test/generate/tables-custom';
import { readAssignment } from '../chart-types/assign';
import { chartTypeDef } from '../chart-types/registry';
import { CompositionError } from '../composition';
import { REGION_KEY_FIELD } from '../geography/types';
import { newChartFromText } from '../new-chart';
import {
  newProject,
  parseProject,
  prepareProject,
  type StudioProject,
  serializeProject,
  updateSpec,
} from '../project';
import { mapOf, tableOf } from '../spec-kind';
import { applyOperation } from './apply';
import type { OperationName } from './types';

const repeats = '6 categories repeat. Sum them, average them, or show a table.';

describe('Switching a chart to a table', () => {
  /** The bar chart of Rate by State an author makes from a table before going back. */
  const barFrom = (table: StudioProject) =>
    applyOk(table, 'chartType.choose', {
      type: 'bar',
      assignment: { labels: ['State'], values: ['Rate'] },
    }).project;
  const toTable = (project: StudioProject) =>
    applyOk(project, 'chartType.choose', { type: 'table' }).project;

  it.each([
    ['fits a phone', 'State,Rate\nOhio,4.5\nUtah,3.125', 'scroll'],
    [
      'is wider than a phone',
      'State,Rate,Households,Renters,Median rent\nOhio,4.5,4717226,1583940,988.5',
      'priority',
    ],
  ])('starts data that %s as a new table of it starts', (_kind, csv, layout) => {
    const started = newChartFromText(csv);
    const rebuilt = tableOf(toTable(barFrom(started)).spec);
    expect(rebuilt?.mobileLayout).toBe(layout);
    expect(rebuilt).toMatchObject({
      mobileLayout: tableOf(started.spec)?.mobileLayout,
      columns: tableOf(started.spec)?.columns,
    });
  });

  it('chooses the layout again and keeps the format an author gave a column', () => {
    const started = newChartFromText('State,Rate\nOhio,4.5\nUtah,3.125');
    const formatted = applyOk(started, 'tableColumn.setFormat', {
      ref: 'column:Rate',
      format: '.3f',
    }).project;
    const authored = applyOk(formatted, 'table.setPhoneLayout', { layout: 'cards' }).project;
    const rebuilt = tableOf(toTable(barFrom(authored)).spec);
    expect(rebuilt?.mobileLayout).toBe('scroll');
    expect(rebuilt?.columns.map((column) => column.format)).toEqual([undefined, '.3f']);
  });
});

describe('Chart type operations', () => {
  it('chooses Lines from the gallery with the current roles and records the type', () => {
    const project = newProject({ ...rates, mark: 'point' });
    const responsive = { preserveEnd: true, labelSummary: true };
    expectEdit(
      project,
      { name: 'chartType.choose', input: { type: 'line' } },
      { ...updateSpec(project, { ...rates, mark: 'line', responsive }), chartType: 'line' },
      'Change chart type to Line',
    );
  });
  it('keeps row identity in the source and leaves row tooltips off histogram bins', () => {
    const project = newProject({
      ...rates,
      encoding: {
        ...rates.encoding,
        key: { field: 'Year', type: 'nominal' },
        tooltip: [{ field: 'Region', type: 'nominal' }],
      },
    });
    const result = run(project, 'chartType.choose', {
      type: 'histogram',
      assignment: { values: ['Rate'] },
    });
    const expected = {
      ...project,
      chartType: 'histogram',
      spec: {
        mark: 'histogram',
        data: rates.data,
        chrome: rates.chrome,
        encoding: { x: rates.encoding.y },
        responsive: { preserveEnd: true, labelSummary: true },
      },
    };
    expect(result).toEqual({
      ok: true,
      project: expected,
      label: 'Change chart type to Histogram',
      notice: 'Removes the tooltip field Region.',
    });
    if (!result.ok) throw new Error(result.message);
    const prepared = prepareProject(result.project, []);
    expect(prepared).toEqual(expected);
    const restored = run(prepared, 'chartType.choose', {
      type: 'line',
      assignment: { labels: ['Year'], values: ['Rate'] },
    });
    expect(restored).toEqual({
      ok: true,
      label: 'Change chart type to Line',
      project: {
        ...project,
        spec: {
          ...rates,
          encoding: {
            key: { field: 'Year', type: 'nominal' },
            x: { field: 'Year', type: 'temporal' },
            y: rates.encoding.y,
          },
          responsive: { preserveEnd: true, labelSummary: true },
        },
      },
    });
  });

  it('restores row identity when a density chart returns to individual observations', () => {
    const key = { field: 'Year', type: 'nominal' } as const;
    const start = newProject({ ...rates, encoding: { ...rates.encoding, key } });
    const density = {
      mark: 'density',
      data: rates.data,
      chrome: rates.chrome,
      encoding: { x: rates.encoding.y },
    } as const;
    const changed = run(start, 'document.replaceSpec', { spec: density });
    expect(changed).toEqual({
      ok: true,
      label: 'Edit the JSON',
      project: { ...start, chartType: 'custom', spec: density },
    });
    if (!changed.ok) throw new Error(changed.message);
    const restored = run(changed.project, 'chartType.choose', {
      type: 'line',
      assignment: { labels: ['Year'], values: ['Revenue'] },
    });
    expect(restored).toEqual({
      ok: true,
      label: 'Change chart type to Line',
      notice: 'Removes the axis title “Rate”.',
      project: {
        ...start,
        spec: {
          ...rates,
          encoding: {
            key,
            x: { field: 'Year', type: 'temporal' },
            y: { field: 'Revenue', type: 'quantitative' },
          },
          responsive: { preserveEnd: true, labelSummary: true },
        },
      },
    });
  });

  it('keeps the source key off a rebuilt chart that still aggregates its values', () => {
    const data = dataTable([
      { id: 'one', name: 'North', value: 2 },
      { id: 'two', name: 'South', value: 4 },
    ]).rows;
    const name = { field: 'name', type: 'nominal' } as const;
    const value = { field: 'value', type: 'quantitative' } as const;
    const mean = { ...value, aggregate: 'mean' } as const;
    const start = newProject({
      mark: 'bar',
      data,
      encoding: { key: { field: 'id', type: 'nominal' }, x: value, y: name },
    });
    const grouped = { mark: 'bar', data, encoding: { x: mean, y: name } } as const;
    const changed = run(start, 'document.replaceSpec', { spec: grouped });
    expect(changed).toEqual({
      ok: true,
      label: 'Edit the JSON',
      project: { ...start, spec: grouped },
    });
    if (!changed.ok) throw new Error(changed.message);
    expect(
      run(changed.project, 'chartType.choose', {
        type: 'column',
        assignment: { labels: ['name'], values: ['value'] },
      }),
    ).toEqual({
      ok: true,
      label: 'Change chart type to Column',
      project: {
        ...start,
        chartType: 'column',
        spec: {
          mark: 'bar',
          data,
          encoding: { x: name, y: mean },
          responsive: { preserveEnd: true, labelSummary: true },
        },
      },
    });
  });

  it('keeps the current roles when choosing Grouped bar', () => {
    const project = newProject(revenueSpec);
    const result = run(project, 'chartType.choose', { type: 'grouped-bar' });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);
    const def = chartTypeDef('grouped-bar');
    if (!def) throw new Error('Missing grouped bar');
    expect(result).toEqual({
      ok: true,
      project: updateSpec(project, {
        ...def.build(project.spec, { labels: ['year'], values: ['revenue'], groupBy: ['company'] }),
        // The build starts from compose's defaults; the authored layout carries over.
        chromeLayout: 'grow',
      }),
      label: 'Change chart type to Grouped bar',
      notice: 'Removes line styles for Amazon, Apple and Alphabet. Removes end labels.',
    });
    expect(result.project.chartType).toBe('grouped-bar');
    expect(readAssignment(result.project.spec)).toEqual({
      labels: ['year'],
      values: ['revenue'],
      groupBy: ['company'],
    });
  });

  it('fills required roles that the current type did not have', () => {
    const project = newProject({
      ...rates,
      encoding: { x: rates.encoding.x, y: rates.encoding.y },
    });
    const result = run(project, 'chartType.choose', { type: 'grouped-bar' });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);
    expect(readAssignment(result.project.spec)).toEqual({
      labels: ['Year'],
      values: ['Rate'],
      groupBy: ['Region'],
    });
  });

  it('a choose of the type already in use with no assignment records nothing', () => {
    const project = newProject(rates);
    const result = run(project, 'chartType.choose', { type: 'line' });
    expect(result).toEqual({ ok: true, project, label: 'Change chart type to Line' });
    if (result.ok) expect(result.project).toBe(project);
  });

  it('refuses Bar on revenue when years repeat', () => {
    const project = newProject(revenueSpec);
    const before = structuredClone(project);
    const result = run(project, 'chartType.choose', { type: 'bar' });
    expect(result).toEqual({ ok: false, reason: 'refused', message: repeats });
    if (result.ok) throw new Error('Expected refusal');
    expect(result.cause).toBeInstanceOf(Error);
    if (!(result.cause instanceof Error)) throw new Error('Expected refusal cause');
    expect(result.cause.cause).toBeInstanceOf(CompositionError);
    expect(project).toEqual(before);
  });

  it('refuses Scatter when the data does not contain two numeric fields', () => {
    expect(run(newProject(revenueSpec), 'chartType.choose', { type: 'point' })).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Needs two numeric columns',
    });
  });

  it.each(['map', 'custom'] as const)('refuses %s outside the gallery', (type) => {
    expect(run(newProject(rates), 'chartType.choose', { type })).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Choose a chart type from the gallery.',
    });
  });

  it('derives the result from its built shape when Group by is the Labels field', () => {
    const project = newProject({
      ...rates,
      data: rates.data.map((row, index) => ({ ...row, Region: `Region ${index}` })),
    });
    const result = run(project, 'chartType.choose', {
      type: 'grouped-bar',
      assignment: { labels: ['Region'], values: ['Rate'], groupBy: ['Region'] },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);
    expect(result.project.chartType).toBe('bar');
  });

  it('rejects an unknown type and a malformed assignment', () => {
    expect(run(newProject(rates), 'chartType.choose', { type: 'unknown' })).toEqual({
      ok: false,
      reason: 'input',
      message:
        '“type” must be one of bar, stacked-bar, grouped-bar, split-bars, lollipop, dot, range, column, stacked-column, grouped-column, line, area, stacked-area, pie, donut, election-donut, histogram, point, table, choropleth, symbolMap, map, custom; received "unknown".',
    });
    expectBadInput(
      newProject(rates),
      'chartType.choose',
      { type: 'line', assignment: false },
      'assignment',
    );
  });
});

describe('Choosing between map types', () => {
  const context = { now: () => 0, newId: () => 'id', geography: LOADED_SETS };
  const apply = (project: StudioProject, name: OperationName, input: unknown) => {
    const result = applyOperation(project, { name, input }, context);
    if (!result.ok) throw new Error(result.message);
    return result;
  };
  const cities = pastedProject(
    dataTable([
      { City: 'Austin', State: 'Texas', Lat: '30.27', Lon: '-97.74', Visits: '120' },
      { City: 'Columbus', State: 'Ohio', Lat: '39.96', Lon: '-83', Visits: '80' },
      { City: 'DC', State: 'Washington DC', Lat: '38.9', Lon: '-77', Visits: '60' },
    ]),
  );

  it('keeps recognized units for symbol size and color after restyling', () => {
    const project = pastedProject(
      dataTable([
        { City: 'Austin', Lat: 30.27, Lon: -97.74, Rate: '92%', Sales: '$1,200' },
        { City: 'Columbus', Lat: 39.96, Lon: -83, Rate: '80%', Sales: '$800' },
      ]),
    );
    const symbols = apply(project, 'chartType.choose', {
      type: 'symbolMap',
      geography: 'us-states',
    });
    expect(symbols.label).toBe('Change chart type to Symbol map');
    expect(mapOf(symbols.project.spec)?.points?.size).toMatchObject({
      field: 'Rate',
      format: '.1f%',
    });
    const edit = apply(symbols.project, 'map.setSymbols', {
      radius: [2, 15],
      color: { field: 'Sales' },
    });
    expect(edit.label).toBe('Set symbol radius to 2 to 15 px');
    expect(mapOf(edit.project.spec)?.points).toMatchObject({
      size: { field: 'Rate', format: '.1f%', scale: { range: [2, 15] } },
      color: { field: 'Sales', format: 'currency' },
    });
    const resize = apply(edit.project, 'map.setSymbols', { sizeField: 'Sales' });
    expect(resize.label).toBe('Size symbols by Sales');
    expect(mapOf(resize.project.spec)?.points?.size).toMatchObject({
      field: 'Sales',
      format: 'currency',
    });
  });

  it('keeps the place fixes of symbols moved onto regions through a choropleth and back', () => {
    const symbols = apply(cities, 'chartType.choose', {
      type: 'symbolMap',
      geography: 'us-states',
    });
    const onRegions = apply(symbols.project, 'map.setSymbols', { place: 'regions' });
    expect(onRegions.label).toBe('Place symbols on regions');
    const fixed = apply(onRegions.project, 'map.assignRegion', {
      place: 'Washington DC',
      featureId: '11',
    }).project;
    const match = { columns: ['State'], assign: { 'Washington DC': '11' } };
    expect(fixed.geography).toEqual({ source: { kind: 'bundled', id: 'us-states' }, match });

    const choropleth = apply(fixed, 'chartType.choose', { type: 'choropleth' });
    expect(choropleth.label).toBe('Change chart type to Choropleth map');
    expect(choropleth.project.geography?.match).toEqual(match);
    expect(choropleth.project.spec.data.map((row) => row[REGION_KEY_FIELD])).toEqual([
      '48',
      '39',
      '11',
    ]);
    const back = apply(choropleth.project, 'chartType.choose', { type: 'symbolMap' }).project;
    expect(back.geography?.match).toEqual(match);
  });

  it('warns before dropping an imported scale with more steps than the editor supports', () => {
    const states = apply(cities, 'chartType.choose', {
      type: 'choropleth',
      geography: 'us-states',
    }).project;
    const map = mapOf(states.spec);
    if (!map?.encoding.color) throw new Error('Expected a map measure');
    const scale = { type: 'quantile', range: Array(10).fill('#888888') } as const;
    const imported = updateSpec(states, {
      ...map,
      encoding: { ...map.encoding, color: { ...map.encoding.color, scale } },
    });
    const table = apply(imported, 'chartType.choose', { type: 'table' });
    expect(table.label).toBe('Change chart type to Table');
    expect(table.notice).toBe('Removes the custom map scale.');
    const opened = parseProject(serializeProject(table.project));
    expect(opened.spec).toEqual(table.project.spec);
  });

  it('reopens a table with its place fixes only for the original boundaries', () => {
    const states = apply(cities, 'chartType.choose', {
      type: 'choropleth',
      geography: 'us-states',
    }).project;
    const fixed = apply(states, 'map.assignRegion', {
      place: 'Washington DC',
      featureId: '11',
    }).project;
    const table = apply(fixed, 'chartType.choose', { type: 'table' });
    expect(table.label).toBe('Change chart type to Table');
    const opened = parseProject(serializeProject(table.project));
    expect(opened.geography).toBeUndefined();
    expect(opened.spec.data).toEqual(cities.spec.data);
    const world = apply(opened, 'chartType.choose', {
      type: 'choropleth',
      geography: 'world-countries',
    });
    expect(world.label).toBe('Change chart type to Choropleth map');
    expect(world.project.geography?.match?.assign).toBeUndefined();
    const restored = apply(opened, 'chartType.choose', {
      type: 'choropleth',
      geography: 'us-states',
    });
    expect(restored.label).toBe('Change chart type to Choropleth map');
    expect(restored.project.geography).toEqual(fixed.geography);
    expect(restored.project.spec.data).toEqual(fixed.spec.data);
  });

  it('restores place matches after a different set on the way', () => {
    const states = apply(cities, 'chartType.choose', {
      type: 'choropleth',
      geography: 'us-states',
    }).project;
    const fixed = apply(states, 'map.assignRegion', { place: 'Washington DC', featureId: '11' });
    const world = apply(fixed.project, 'chartType.choose', {
      type: 'symbolMap',
      geography: 'world-countries',
    }).project;
    expect(world.geography).toEqual({ source: { kind: 'bundled', id: 'world-countries' } });
    const back = apply(parseProject(serializeProject(world)), 'chartType.choose', {
      type: 'choropleth',
      geography: 'us-states',
    });
    expect(back.label).toBe('Change chart type to Choropleth map');
    expect(back.project.geography).toEqual(fixed.project.geography);
    expect(back.project.spec.data).toEqual(fixed.project.spec.data);
  });
});

describe('The height a new chart starts at', () => {
  const table = pastedProject(
    dataTable([
      { region: 'North', value: '12' },
      { region: 'South', value: '9' },
    ]),
  );
  const context = {
    now: () => 0,
    newId: () => 'id',
    geography: LOADED_SETS,
    newChartHeight: 500,
  };
  const chosen = (project: StudioProject, type: string) => {
    const result = applyOperation(project, { name: 'chartType.choose', input: { type } }, context);
    if (!result.ok) throw new Error(result.message);
    return result.project;
  };
  const height = (project: StudioProject) =>
    'height' in project.spec ? project.spec.height : undefined;

  it('is set when a table becomes a chart, by choice or by suggestion', () => {
    expect(height(chosen(table, 'bar'))).toBe(500);
    const suggested = applyOperation(
      table,
      { name: 'chartType.applyFirstSuggestion', input: {} },
      context,
    );
    expect(suggested.ok && height(suggested.project)).toBe(500);
  });

  it('is left alone on a chart that changes type, and on a table that stays one', () => {
    const automatic = run(table, 'chartType.choose', { type: 'bar' });
    if (!automatic.ok) throw new Error(automatic.message);
    expect(height(automatic.project)).toBeUndefined();
    expect(height(chosen(automatic.project, 'column'))).toBeUndefined();
    expect('height' in chosen(table, 'table').spec).toBe(false);
  });
});
