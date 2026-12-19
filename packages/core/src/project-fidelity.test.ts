import type { ChartSpec, GeoMapSpec, TableSpec } from '@opendata-ai/openchart-core';
import { compileChart, validateSpec } from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import { referencePatterns } from '../samples/patterns';
import { chartTypeDef } from './chart-types/registry';
import { encodingFields } from './composition';
import { importDelimited } from './document';
import { newProject, parseProject, prepareProject, replaceSource, updateSpec } from './project';
import { table, viewport } from './project.test-support';
import { stepsFromPreparation } from './recipe/legacy';

describe('project fidelity at authoring boundaries', () => {
  it('rejects replacement or edited source rows that introduce implicit category aggregation', () => {
    const chart = chartTypeDef('bar')!.build(
      { ...table, data: table.data.filter((row) => row.year === '2024') },
      { labels: ['place'], values: ['value'] },
    );
    const project = newProject(chart);
    const replacement = importDelimited('place,year,value,upper\nC,2024,10,12\nC,2025,20,22');
    expect(() => replaceSource(project, replacement, {})).toThrow(
      '1 category repeats. Sum them, average them, or show a table.',
    );
    expect(() =>
      prepareProject(
        {
          ...project,
          source: project.source.map((row) => ({ ...row, place: 'A' })),
        },
        stepsFromPreparation({}),
      ),
    ).toThrow('1 category repeats. Sum them, average them, or show a table.');
    // Recovering an explicitly authored aggregate chart must still preserve it.
    const authored = newProject({ ...chart, data: [...chart.data, chart.data[0]] });
    expect(parseProject(JSON.stringify(authored)).spec.data).toEqual(authored.spec.data);
  });
  it('does not silently aggregate additional summary groups into an existing chart', () => {
    const preparation = { summary: { groupby: ['place'], field: 'value', op: 'mean' as const } };
    const prepared = prepareProject(newProject(table), stepsFromPreparation(preparation));
    const project = updateSpec(
      prepared,
      chartTypeDef('bar')!.build(prepared.spec, { labels: ['place'], values: ['value'] }),
    );
    expect(() =>
      prepareProject(
        project,
        stepsFromPreparation({ summary: { ...preparation.summary, groupby: ['place', 'year'] } }),
      ),
    ).toThrow('2 categories repeat. Sum them, average them, or show a table.');
  });
  it('rejects unsupported lollipop axes and keeps one observation per category and series', () => {
    const input = { ...table, data: table.data.filter((row) => row.year === '2024') };
    expect(() =>
      chartTypeDef('lollipop')!.build(input, { labels: ['value'], values: ['place'] }),
    ).toThrow('numeric X');
    const grouped = chartTypeDef('lollipop')!.build(table, {
      labels: ['place'],
      values: ['value'],
      groupBy: ['year'],
    });
    expect(
      compileChart(grouped, viewport).marks.filter((mark) => mark.type === 'point'),
    ).toHaveLength(3);
    expect(() =>
      chartTypeDef('lollipop')!.build(
        { ...table, data: [...table.data, table.data[0]] },
        { labels: ['place'], values: ['value'], groupBy: ['year'] },
      ),
    ).toThrow('1 category repeats. Sum them, average them, or show a table.');
  });
  it('offers transform outputs for chart composition while table conversion keeps source rows', () => {
    // This is the on-disk shape the reader must accept or refuse.
    const source: ChartSpec = {
      mark: 'bar',
      data: table.data,
      transform: [
        { aggregate: [{ field: 'value', op: 'mean', as: 'average' }], groupby: ['place'] },
      ],
      encoding: {
        x: { field: 'place', type: 'nominal' },
        y: { field: 'average', type: 'quantitative' },
      },
    };
    expect(encodingFields(source)).toEqual(['place', 'average']);
    const composed = chartTypeDef('line')!.build(source, {
      labels: ['place'],
      values: ['average'],
    });
    expect(composed).toMatchObject({ transform: source.transform, data: source.data });
    expect(compileChart(composed, viewport).marks.some((mark) => mark.type === 'line')).toBe(true);
    const asTable = chartTypeDef('table')!.build(source, {}) as TableSpec;
    expect(asTable.data).toEqual(source.data);
    expect(asTable.columns.map((column) => column.key)).not.toContain('average');
  });
  it('restores authored column styles and never adds intentionally hidden source fields', () => {
    // This is the on-disk shape the reader must accept or refuse.
    const spec: TableSpec = {
      type: 'table',
      data: [{ name: 'A', value: 2, extra: 3, secret: 4 }],
      columns: [
        { key: 'name' },
        { key: 'value', format: '$,.0f' },
        { key: 'extra', heatmap: {}, priority: 3 },
      ],
    };
    const original = newProject(spec);
    expect(parseProject(JSON.stringify(original)).spec).toEqual(spec);
    const prepared = prepareProject(
      original,
      stepsFromPreparation({
        summary: { groupby: ['name'], field: 'value', op: 'sum' },
      }),
    );
    const reopened = parseProject(JSON.stringify(prepared));
    expect((prepareProject(reopened, stepsFromPreparation({})).spec as TableSpec).columns).toEqual(
      spec.columns,
    );
    const edited = updateSpec(original, { ...spec, columns: spec.columns.slice(0, 2) });
    expect((parseProject(JSON.stringify(edited)).spec as TableSpec).columns).toEqual(
      spec.columns.slice(0, 2),
    );
  });
  it('saves authored metadata and key edits without silently reverting them', () => {
    // This is the on-disk shape the reader must accept or refuse.
    const spec: ChartSpec = {
      mark: 'bar',
      data: [{ name: 'A', id: 'a', alt: 'b', value: 10 }],
      fields: { value: { unit: 'USD' } },
      encoding: {
        x: { field: 'value', type: 'quantitative' },
        y: { field: 'name', type: 'nominal' },
        key: { field: 'id', type: 'nominal' },
      },
    };
    const changed = updateSpec(newProject(spec), {
      ...spec,
      fields: { value: { unit: 'EUR' } },
      encoding: { ...spec.encoding, key: { field: 'alt', type: 'nominal' } },
    });
    const restored = parseProject(JSON.stringify(changed));
    expect(restored.spec.fields?.value.unit).toBe('EUR');
    expect((restored.spec as ChartSpec).encoding.key?.field).toBe('alt');
    expect(prepareProject(newProject(spec), stepsFromPreparation({})).spec).toMatchObject({
      encoding: { key: { field: 'id' } },
    });
  });
  it('replaces a count chart source while retaining its derived numeric measure and design', () => {
    const prepared = prepareProject(
      newProject(table),
      stepsFromPreparation({
        summary: { groupby: ['place'], field: '', op: 'count' },
      }),
    );
    const chart = updateSpec(
      prepared,
      chartTypeDef('bar')!.build(prepared.spec, { labels: ['place'], values: ['Row count'] }),
    );
    const imported = importDelimited(
      'place,year,value,upper\nC,2024,10,12\nC,2025,20,22\nC,2026,30,32',
    );
    const replacement = replaceSource(chart, imported, {});
    expect(replacement.source).toHaveLength(3);
    expect(replacement.spec.chrome).toEqual(table.chrome);
    expect(replacement.spec.data[0]['Row count']).toBe(3);
    expect(compileChart(replacement.spec as ChartSpec, viewport).marks).toHaveLength(1);
  });
  it('keeps prepared metadata and identity edits when values recompute', () => {
    const preparation = { summary: { groupby: ['place'], field: 'value', op: 'mean' as const } };
    const prepared = prepareProject(newProject(table), stepsFromPreparation(preparation));
    const edited = updateSpec(prepared, {
      ...prepared.spec,
      fields: { value: { unit: 'EUR' } },
      rowKey: 'place',
    } as TableSpec);
    const reopened = parseProject(JSON.stringify(edited));
    const refreshed = prepareProject(
      { ...reopened, source: reopened.source.map((row) => ({ ...row, value: 20 })) },
      stepsFromPreparation(preparation),
    );
    expect(refreshed.spec.fields?.value.unit).toBe('EUR');
    expect((refreshed.spec as TableSpec).rowKey).toBe('place');
    expect(refreshed.spec.data.map((row) => row.value)).toEqual([20, 20]);
    expect(prepareProject(refreshed, stepsFromPreparation({})).spec.fields).toEqual(table.fields);
  });
  it('keeps a grouping column named _studioGroup and gives counts clean measure semantics', () => {
    // This is the on-disk shape the reader must accept or refuse.
    const spec: TableSpec = {
      type: 'table',
      data: [
        { _studioGroup: 'A', value: 0.2 },
        { _studioGroup: 'A', value: 0.3 },
      ],
      fields: { value: { type: 'number', unit: '%', representation: 'proportion' } },
      columns: [{ key: '_studioGroup' }, { key: 'value', format: '.1%' }],
    };
    const prepared = prepareProject(
      newProject(spec),
      stepsFromPreparation({ summary: { groupby: ['_studioGroup'], field: '', op: 'count' } }),
    );
    expect(prepared.spec.data[0]).toMatchObject({ _studioGroup: 'A', 'Row count': 2 });
    expect(prepared.spec.fields?.['Row count']).toEqual({
      type: 'number',
      unit: 'rows',
      measure: 'row-count',
    });
    expect((prepared.spec as TableSpec).rowKey).toBe('__studioGroup');
    expect(
      (prepared.spec as TableSpec).columns.find((column) => column.key === 'Row count')?.format,
    ).toBeUndefined();
    expect(
      (
        prepareProject(parseProject(JSON.stringify(prepared)), stepsFromPreparation({}))
          .spec as TableSpec
      ).columns,
    ).toEqual(spec.columns);
  });
  it('round trips an accepted source whose envelope exceeds the plain-spec import limit', () => {
    const imported = importDelimited(`name,value\n${'A'.repeat(2_600_000)},10`);
    // This is the on-disk shape the reader must accept or refuse.
    const project = newProject({ type: 'table', data: imported.rows, columns: [{ key: 'value' }] });
    const backup = JSON.stringify(project);
    expect(backup.length).toBeGreaterThan(5_000_000);
    expect(parseProject(backup).source[0].name).toHaveLength(2_600_000);
  });
  it('prepares the supported 20,000 unique-group workload without scanning source for every output', () => {
    // This is the on-disk shape the reader must accept or refuse.
    const project = newProject({
      type: 'table',
      data: Array.from({ length: 20_000 }, (_, id) => ({ id, value: id })),
      columns: [{ key: 'id' }, { key: 'value' }],
    });
    const prepared = prepareProject(
      project,
      stepsFromPreparation({
        summary: { groupby: ['id'], field: 'value', op: 'mean' },
      }),
    );
    expect(prepared.spec.data).toHaveLength(20_000);
    expect(prepared.spec.data.at(-1)?.value).toBe(19_999);
  });
  it.each(['facet', 'row', 'column'] as const)(
    'restores separate %s small multiples without accepting within-facet duplicates',
    (facet) => {
      const filtered = prepareProject(
        newProject(table),
        stepsFromPreparation({
          filter: { field: 'year', value: '2024' },
        }),
      );
      const chart = chartTypeDef('bar')!.build(filtered.spec, {
        labels: ['place'],
        values: ['value'],
      }) as ChartSpec;
      const faceted = updateSpec(filtered, {
        ...chart,
        encoding: { ...chart.encoding, [facet]: { field: 'year', type: 'nominal' } },
      } as ChartSpec);
      expect(prepareProject(faceted, stepsFromPreparation({})).spec.data).toEqual(table.data);
      const quantitative = updateSpec(filtered, {
        ...chart,
        encoding: { ...chart.encoding, color: { field: 'value', type: 'quantitative' } },
      } as ChartSpec);
      expect(() => prepareProject(quantitative, stepsFromPreparation({}))).toThrow(
        '2 categories repeat. Sum them, average them, or show a table.',
      );
      expect(() =>
        prepareProject(
          { ...faceted, source: [...faceted.source, faceted.source[0]] },
          stepsFromPreparation({}),
        ),
      ).toThrow('1 category repeats. Sum them, average them, or show a table.');
    },
  );
  it('does not turn a mean comparison into implicit sums when source rows are restored', () => {
    const prepared = prepareProject(
      newProject(table),
      stepsFromPreparation({
        summary: { groupby: ['place'], field: 'value', op: 'mean' },
      }),
    );
    const chart = updateSpec(
      prepared,
      chartTypeDef('bar')!.build(prepared.spec, { labels: ['place'], values: ['value'] }),
    );
    expect(() => prepareProject(chart, stepsFromPreparation({}))).toThrow(
      '2 categories repeat. Sum them, average them, or show a table.',
    );
    const asTable = updateSpec(chart, chartTypeDef('table')!.build(chart.spec, {}));
    expect(prepareProject(asTable, stepsFromPreparation({})).spec.data).toEqual(table.data);
  });
  it('migrates v8 saved specs and studio projects to valid v9 documents', () => {
    const mapSpec = referencePatterns.find((pattern) => pattern.id === 'map')!.spec as GeoMapSpec;
    const legacyMap = {
      ...mapSpec,
      encoding: {
        ...mapSpec.encoding,
        color: { field: 'gdp', type: 'quantitative', title: 'GDP per capita · US$' },
      },
      valueFormat: '$,.0f',
    };
    const reopenedMap = parseProject(JSON.stringify(legacyMap)).spec as GeoMapSpec;
    expect('valueFormat' in reopenedMap).toBe(false);
    expect(reopenedMap.encoding.color?.format).toBe('$,.0f');
    expect(validateSpec(reopenedMap).valid).toBe(true);

    const legacyProject = {
      format: 'openchart-studio',
      version: 1,
      // This is the on-disk shape the reader must accept or refuse.
      spec: {
        mark: 'line',
        data: [
          { year: '2023', company: 'A', value: 10 },
          { year: '2024', company: 'A', value: 20 },
          { year: '2023', company: 'B', value: 15 },
          { year: '2024', company: 'B', value: 25 },
        ],
        encoding: {
          x: { field: 'year', type: 'ordinal' },
          y: { field: 'value', type: 'quantitative' },
          color: { field: 'company', type: 'nominal' },
        },
        animation: 'legacy',
        labels: { density: 'endpoints', offsets: { A: { dx: 4, dy: -2 } } },
        annotations: [{ type: 'rule', y: 15, label: 'Baseline' }],
      },
      source: [
        { year: '2023', company: 'A', value: 10 },
        { year: '2024', company: 'A', value: 20 },
        { year: '2023', company: 'B', value: 15 },
        { year: '2024', company: 'B', value: 25 },
      ],
      preparation: {},
    };
    const reopenedChart = parseProject(JSON.stringify(legacyProject)).spec as ChartSpec;
    expect(reopenedChart.animation).toBe(true);
    expect(reopenedChart.annotations?.[0]?.type).toBe('refline');
    expect(validateSpec(reopenedChart).valid).toBe(true);
  });
  it('requires an explicit preparation choice before drawing overlapping category observations', () => {
    expect(() =>
      chartTypeDef('bar')!.build(table, { labels: ['place'], values: ['value'] }),
    ).toThrow('2 categories repeat. Sum them, average them, or show a table.');
    expect(() =>
      prepareProject(
        newProject(
          chartTypeDef('bar')!.build(
            { ...table, data: table.data.slice(0, 1) },
            { labels: ['place'], values: ['value'] },
          ),
        ),
        stepsFromPreparation({ summary: { groupby: ['year'], field: 'value', op: 'mean' } }),
      ),
    ).toThrow('removes fields');
  });
});
