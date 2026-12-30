import type { ChartSpec, TableSpec } from '@opendata-ai/openchart-core';
import { compileChart, validateSpec } from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import { referencePatterns, revenueSpec } from '../samples/patterns';
import { chartTypeDef } from './chart-types/registry';
import { checkImportSize, coerceField, fieldType, importDelimited } from './document';
import { applyElementEdit } from './edit';
import { recordOperation, redoHistory, redoLabel, undoHistory, undoLabel } from './history';
import { newProject, parseProject, prepareProject, serializeProject, updateSpec } from './project';
import { stepsFromPreparation } from './recipe/legacy';
import type { RecipeStep } from './recipe/types';

describe('workbench document', () => {
  it('imports quoted CSV and preserves identifiers, missing values and persistent row keys', () => {
    let count = 0;
    const result = importDelimited(
      'id,name,value\n001,"One, two",12.5\n002,Three,',
      () => `row-${count++}`,
    );
    expect(result.rows).toEqual([
      { _rowId: 'row-0', id: '001', name: 'One, two', value: 12.5 },
      { _rowId: 'row-1', id: '002', name: 'Three', value: null },
    ]);
    expect(result.fields.id).toBe('text');
    expect(() => importDelimited('x,x\n1,2')).toThrow(
      'Row 1 is the header. Columns 1 and 2 are both called x.',
    );
    expect(() => importDelimited('x,y\n1,2,3')).toThrow(
      'Row 2 has 3 values and the header has 2 columns.',
    );
  });
  it('undoes and redoes complete document edits', () => {
    const original = newProject(revenueSpec);
    const edited = updateSpec(original, { ...revenueSpec, chrome: { title: 'Edited' } });
    const label = 'Rename to “Edited”';
    const next = recordOperation({ past: [], present: original, future: [] }, edited, label);
    expect(undoLabel(next)).toBe(label);
    const undone = undoHistory(next);
    expect(undone.present).toEqual(original);
    expect(redoLabel(undone)).toBe(label);
    const redone = redoHistory(undone);
    expect(redone.present).toEqual(next.present);
    expect(undoLabel(redone)).toBe(label);
  });
  it('rejects malformed quotes instead of silently truncating or merging imported values', () => {
    for (const text of ['name,value\nA,"12', 'name,value\nA,"12"3', 'name,value\nA,1"2'])
      expect(() => importDelimited(text)).toThrow('quoted values');
    const imported = importDelimited('"name\tlabel",value\n"One ""quoted""\nlabel",12');
    expect(imported.rows[0]).toMatchObject({ 'name\tlabel': 'One "quoted"\nlabel', value: 12 });
    expect(importDelimited('Amount, USD\tYear\n12\t2024').rows[0]).toMatchObject({
      'Amount, USD': 12,
      Year: '2024',
    });
  });
  it('keeps every reference pattern a valid portable spec', () => {
    for (const pattern of referencePatterns)
      expect(validateSpec(pattern.spec).errors, pattern.id).toEqual([]);
  });
  it('reopens a points-only map whose basemap still has a choropleth encoding', () => {
    const sample = referencePatterns.find(({ id }) => id === 'map')?.spec;
    if (!sample || !('type' in sample) || sample.type !== 'map') throw new Error('Missing map.');
    const spec = {
      ...sample,
      data: [],
      points: {
        data: [{ longitude: 10, latitude: 20 }],
        longitude: { field: 'longitude', type: 'quantitative' },
        latitude: { field: 'latitude', type: 'quantitative' },
      },
    };
    const imported = parseProject(JSON.stringify(spec));
    expect(parseProject(serializeProject(imported))).toEqual(imported);
  });
  it('reopens a count recipe whose ignored field is also its grouping key', () => {
    const source = [{ region: 'North' }, { region: 'North' }, { region: 'South' }];
    // This is the on-disk shape the reader must accept or refuse.
    const saved = newProject({ type: 'table', data: source, columns: [{ key: 'region' }] });
    const recipe: RecipeStep[] = [
      {
        id: 'count',
        owner: 'data',
        kind: 'summarize',
        op: 'count',
        groupby: ['region'],
        field: 'region',
      },
    ];
    const reopened = parseProject(serializeProject({ ...saved, recipe }));
    expect(reopened.recipe).toEqual(recipe);
    expect(reopened.spec.data.map(({ _studioGroup, ...row }) => row)).toEqual([
      { region: 'North', 'Row count': 2 },
      { region: 'South', 'Row count': 1 },
    ]);
  });
  it('types a column holding JSON objects as text instead of throwing', () => {
    const rows: Record<string, unknown>[] = [
      { region: { toString: 'West' }, amount: 1, code: Object.create(null), mixed: 2 },
      {
        region: { name: 'East' },
        amount: 2,
        code: Object.create(null),
        mixed: { toString: () => '3' },
      },
    ];
    expect(['region', 'amount', 'code', 'mixed'].map((field) => fieldType(rows, field))).toEqual([
      'text',
      'number',
      'text',
      'text',
    ]);
  });
  it('preserves explicit field types through portable JSON and rejects ambiguous conversions', () => {
    const fields = JSON.parse(JSON.stringify({ value: { type: 'text' } }));
    expect(fieldType([{ value: '120' }], 'value', fields)).toBe('text');
    expect(() => coerceField('2025-02-29', 'date')).toThrow('valid ISO date');
    expect(coerceField('2024-02-29', 'date')).toBe('2024-02-29T00:00:00.000Z');
    expect(() => coerceField('0x10', 'number')).toThrow('not a number');
    expect(() => coerceField(' ', 'number')).toThrow('not a number');
    expect(() => checkImportSize('a'.repeat(5_000_001))).toThrow('5 MB');
    expect(() => importDelimited(`x\n${'1\n'.repeat(20_001)}`)).toThrow('20,000');
  });
  it('persists direct edits without dropping authored text styles and supports undo', () => {
    const source = {
      ...revenueSpec,
      chrome: { title: { text: 'Original', style: { color: '#0f766e' } } },
    };
    const edited = applyElementEdit(source, {
      ops: [{ op: 'set', path: '/chrome/title/text', value: 'Revised' }],
    });
    expect(edited.chrome?.title).toEqual({ text: 'Revised', style: { color: '#0f766e' } });
    expect(source.chrome.title.text).toBe('Original');
    const original = newProject(source);
    const history = recordOperation(
      { past: [], present: original, future: [] },
      updateSpec(original, edited),
      'Edit the chart',
    );
    expect(undoLabel(history)).toBe('Edit the chart');
    expect(undoHistory(history).present).toEqual(original);
    expect(() =>
      applyElementEdit(source, { ops: [{ op: 'remove', path: '/chrome/nonexistent' }] }),
    ).toThrow();
  });
});

const rows = importDelimited(
  'place,year,value,upper\nA,2024,10,15\nA,2025,,18\nB,2024,30,32\nB,2025,50,53',
  (() => {
    let id = 0;
    return () => String(++id);
  })(),
);
// This is the on-disk shape the reader must accept or refuse.
const table: TableSpec = {
  type: 'table',
  data: rows.rows,
  fields: {
    ...Object.fromEntries(Object.entries(rows.fields).map(([key, type]) => [key, { type }])),
    [rows.key]: { type: 'text', role: 'identity' },
  },
  rowKey: rows.key,
  columns: ['place', 'year', 'value', 'upper'].map((key) => ({ key })),
  chrome: { title: 'Our evidence', source: 'Survey' },
  watermark: false,
};
const viewport = { width: 640, height: 400, onWarn: () => {} };

describe('authoring with public package artifacts', () => {
  it('summarizes, changes composition, saves/reopens, undoes and restores the original source', () => {
    const original = newProject(table);
    const summarized = prepareProject(
      original,
      stepsFromPreparation({
        summary: { groupby: ['place'], field: 'value', op: 'mean' },
      }),
    );
    expect(summarized.source).toEqual(rows.rows);
    expect(summarized.spec.data.map((row) => row.value)).toEqual([10, 40]);
    const chart = chartTypeDef('bar')!.build(summarized.spec, {
      labels: ['place'],
      values: ['value'],
    }) as ChartSpec;
    const project = updateSpec(summarized, chart);
    const layout = compileChart(project.spec, viewport);
    expect(
      layout.marks.filter((mark) => mark.type === 'rect').map((mark) => mark.data.value),
    ).toEqual([10, 40]);
    const reopened = parseProject(JSON.stringify(project));
    expect(reopened).toEqual(project);
    const restored = prepareProject(
      updateSpec(reopened, chartTypeDef('table')!.build(reopened.spec, {})),
      [],
    );
    expect(restored.spec.data).toEqual(rows.rows);
    const label = 'Change chart type to Bars';
    const history = recordOperation({ past: [], present: original, future: [] }, project, label);
    expect(undoLabel(history)).toBe(label);
    const undone = undoHistory(history);
    expect(undone.present).toEqual(original);
    expect(redoLabel(undone)).toBe(label);
    expect(redoHistory(undone).present).toEqual(project);
  });
});
