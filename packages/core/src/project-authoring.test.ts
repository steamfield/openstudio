import { type ChartSpec, type GeoMapSpec, SEQUENTIAL_PALETTES } from '@opendata-ai/openchart-core';
import {
  compileChart,
  compileGeoMap,
  compileTable,
  validateSpec,
} from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import { referencePatterns } from '../samples/patterns';
import { deriveChartType } from './chart-type';
import { chartTypeDef } from './chart-types/registry';
import { importDelimited } from './document';
import { tableProject } from './new-chart';
import { newProject, parseProject, prepareProject, replaceSource } from './project';
import { table, viewport } from './project.test-support';
import { stepsFromPreparation } from './recipe/legacy';

const ids = () => {
  let id = 0;
  return () => String(++id);
};

describe('authoring with public package artifacts', () => {
  it('keeps grouping identity stable through sorting and rejects a malformed recipe step', () => {
    const preparation = { summary: { groupby: ['place'], field: 'value', op: 'sum' as const } };
    const first = prepareProject(newProject(table), stepsFromPreparation(preparation));
    const second = prepareProject(
      newProject({ ...table, data: [...table.data].reverse() }),
      stepsFromPreparation(preparation),
    );
    expect(first.spec.data.find((row) => row.place === 'A')?._studioGroup).toBe(
      second.spec.data.find((row) => row.place === 'A')?._studioGroup,
    );
    expect(() =>
      parseProject(JSON.stringify({ ...first, recipe: [{ ...first.recipe[0], op: 'guess' }] })),
    ).toThrow('recipe');
  });
  it('replaces renamed source columns without dropping design or preparation', () => {
    const project = prepareProject(
      newProject(table),
      stepsFromPreparation({ filter: { field: 'year', value: '2024' } }),
    );
    const imported = importDelimited('region,date,amount,limit\nC,2024,70,75\nD,2025,90,95');
    expect(() => replaceSource(project, imported, {})).toThrow('Map the replacement fields');
    const replaced = replaceSource(project, imported, {
      place: 'region',
      year: 'date',
      value: 'amount',
      upper: 'limit',
    });
    expect(replaced.spec.chrome).toEqual(table.chrome);
    expect(replaced.source).toHaveLength(2);
    expect(replaced.spec.data).toHaveLength(1);
    expect(replaced.spec.data[0]).toMatchObject({ place: 'C', value: 70 });
    expect(replaced.spec).toMatchObject({ type: 'table', columns: table.columns });
  });
  it.each(['bar', 'line', 'area', 'point', 'lollipop', 'range', 'histogram'] as const)(
    'compiles a %s composition without losing source rows or editorial chrome',
    (kind) => {
      const input = ['bar', 'lollipop', 'range'].includes(kind)
        ? {
            ...table,
            data: table.data.map((row) => ({ ...row, place: `${row.place} ${row.year}` })),
          }
        : table;
      const assignment =
        kind === 'point'
          ? { x: ['value'], y: ['value'] }
          : kind === 'histogram'
            ? { values: ['value'] }
            : kind === 'line' || kind === 'area'
              ? { labels: ['year'], values: ['value'], groupBy: ['place'] }
              : { labels: ['place'], values: ['value'], end: ['upper'] };
      const spec = chartTypeDef(kind === 'area' ? 'stacked-area' : kind)!.build(input, assignment);
      if (kind === 'area') expect(deriveChartType(spec)).toBe('stacked-area');
      expect(spec.chrome).toEqual(table.chrome);
      expect(spec.data).toBe(input.data);
      const layout = compileChart(spec, viewport);
      expect(layout.marks.length).toBeGreaterThan(0);
      expect(JSON.stringify(layout.marks)).not.toContain('NaN');
    },
  );
  it('compiles data format, refline and table visualization settings', () => {
    const chart = chartTypeDef('bar')!.build(
      { ...table, data: table.data.filter((row) => row.year === '2024') },
      { labels: ['place'], values: ['value'] },
    ) as ChartSpec;
    const layout = compileChart(
      {
        ...chart,
        encoding: {
          ...chart.encoding,
          x: { ...chart.encoding.x, field: 'value', type: 'quantitative', format: '$,.0f' },
        },
        annotations: [{ type: 'refline', x: 20, label: 'Target', responsive: false }],
      },
      viewport,
    );
    expect(layout.annotations.some((annotation) => annotation.type === 'refline')).toBe(true);
    const renderedTable = compileTable(
      {
        ...table,
        columns: [
          { key: 'place', priority: 1 },
          { key: 'value', format: '$,.0f', bar: {}, priority: 1 },
        ],
        mobileLayout: 'priority',
      },
      { ...viewport, width: 320 },
    );
    expect(renderedTable.rows.length).toBeGreaterThan(0);
  });
  it('validates every offered map palette and uses its actual colors', () => {
    const source = referencePatterns.find((pattern) => pattern.id === 'map')!.spec as GeoMapSpec;
    for (const [scheme, colors] of Object.entries(SEQUENTIAL_PALETTES)) {
      const spec: GeoMapSpec = {
        ...source,
        encoding: { ...source.encoding, color: { ...source.encoding.color!, scale: { scheme } } },
      };
      expect(validateSpec(spec).valid).toBe(true);
      const layout = compileGeoMap(spec, viewport);
      expect(
        layout.features
          .filter((feature) => !feature.noData)
          .every((feature) => colors.includes(feature.fill)),
      ).toBe(true);
    }
  });
  it('reports duplicate map observations rather than silently coloring with the last one', () => {
    const spec = referencePatterns.find((pattern) => pattern.id === 'map')!.spec as GeoMapSpec;
    const duplicate = { ...spec, data: [...spec.data, { ...spec.data[0], gdp: 999999 }] };
    const layout = compileGeoMap(duplicate, viewport);
    expect(layout.warnings.some((warning) => warning.code === 'DUPLICATE_DATA_KEYS')).toBe(true);
    const key = String(spec.data[0][spec.encoding.key!.field]);
    expect(layout.features.find((feature) => String(feature.id) === key)?.data).not.toMatchObject({
      gdp: 999999,
    });
  });
});

describe('replaceSource percent columns', () => {
  it('marks a column that becomes percent', () => {
    const project = tableProject(importDelimited('place,rate\nA,10\nB,20', ids()));
    expect(project.sourceFields?.rate).toEqual({ type: 'number' });
    const replaced = replaceSource(project, importDelimited('place,rate\nA,12%\nB,25%', ids()), {});
    expect(replaced.sourceFields?.rate).toEqual({ type: 'number', representation: 'percent' });
  });

  it('clears the mark on a column that stops being percent', () => {
    const project = tableProject(importDelimited('place,rate\nA,10%\nB,20%', ids()));
    expect(project.sourceFields?.rate).toEqual({ type: 'number', representation: 'percent' });
    const replaced = replaceSource(project, importDelimited('place,rate\nA,12\nB,25', ids()), {});
    expect(replaced.sourceFields?.rate).toEqual({ type: 'number' });
  });
});
