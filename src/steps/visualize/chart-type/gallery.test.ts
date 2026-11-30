import type {
  ChartSpec,
  CompositionRecommendation,
  TableSpec,
  VizSpec,
} from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compositionOf, pickedSpec, suggestionSpec } from '../../../core/chart-type';
import {
  type Composition,
  compositionNames,
  defaultRoles,
  encodingFields,
} from '../../../core/composition';
import { newProject } from '../../../core/project';
import type { SupportedSpec } from '../../../editor/canvas/Preview';
import { referencePatterns, revenueSpec } from '../../../samples/patterns';
import {
  COMPOSITION_GROUPS,
  compositionFit,
  compositionFits,
  QUESTION_OPTIONS,
  REQUIRED_ROLES,
  TILE_NAMES,
  thumbnailKind,
} from './gallery';
import { currentRoles } from './roles';

function pattern(id: string): SupportedSpec {
  const found = referencePatterns.find((item) => item.id === id);
  if (!found) throw new Error(`No sample ${id}`);
  return newProject(found.spec).spec;
}

const compositions = Object.keys(compositionNames) as Composition[];

const textTable: TableSpec = {
  type: 'table',
  data: [
    { name: 'Ada', city: 'London' },
    { name: 'Grace', city: 'Arlington' },
  ],
  columns: [{ key: 'name' }, { key: 'city' }],
};

function recommendation(spec: VizSpec): CompositionRecommendation {
  return { id: 'bars', title: 'Bars', reason: 'Compare totals.', tradeoff: 'Hides time.', spec };
}

describe('chart gallery', () => {
  it('puts each composition in exactly one group, in group order', () => {
    expect(COMPOSITION_GROUPS.map((group) => group.name)).toEqual([
      'Bars and columns',
      'Lines and areas',
      'Distribution',
      'Correlation',
      'Tables and maps',
    ]);
    const grouped = COMPOSITION_GROUPS.flatMap((group) => group.kinds);
    expect(grouped).toEqual([
      'bar',
      'lollipop',
      'range',
      'line',
      'area',
      'histogram',
      'point',
      'table',
    ]);
    expect([...grouped].sort()).toEqual([...compositions].sort());
  });

  it('names range tiles Interval and the rest as the prototype did', () => {
    expect(TILE_NAMES.range).toBe('Interval');
    expect(TILE_NAMES.point).toBe('Scatter');
    expect(TILE_NAMES.bar).toBe('Bars');
  });

  it('asks the questions in order and needs the prototype roles for each', () => {
    expect(QUESTION_OPTIONS.map((option) => option.label)).toEqual([
      'Comparison',
      'Change over time',
      'Distribution',
      'Parts of a whole',
      'Geography',
      'Relationship',
    ]);
    expect(REQUIRED_ROLES.change).toEqual(['time', 'measure', 'series']);
    expect(REQUIRED_ROLES.relationships).toEqual(['measure', 'secondMeasure']);
  });

  it.each([
    ['line', 'line'],
    ['ranking', 'bar'],
    ['composition', 'area'],
    ['distribution', 'point'],
    ['change', 'range'],
    ['map', null],
    ['table', 'table'],
    ['narrative', 'line'],
  ])('reads the %s sample as %s', (id, kind) => {
    expect(compositionOf(pattern(id))).toBe(kind);
  });

  it('reads beeswarm and circle marks as point', () => {
    expect(compositionOf({ ...revenueSpec, mark: 'circle' } as ChartSpec)).toBe('point');
    expect(compositionOf({ ...revenueSpec, mark: { type: 'beeswarm' } } as ChartSpec)).toBe(
      'point',
    );
  });

  it('explains which kinds the revenue fields cannot make', () => {
    expect(compositionFit('point', revenueSpec)).toBe('Needs two numeric columns');
    expect(compositionFit('range', revenueSpec)).toBe(
      'Needs two numeric columns and a category column',
    );
    for (const kind of ['line', 'area', 'bar', 'lollipop', 'histogram', 'table'] as const)
      expect(compositionFit(kind, revenueSpec)).toBeUndefined();
  });

  it('needs a numeric column for every chart kind of a text-only table', () => {
    for (const kind of compositions.filter((item) => item !== 'table'))
      expect(compositionFit(kind, textTable)).toBe('Needs one numeric column');
    expect(compositionFit('table', textTable)).toBeUndefined();
  });

  it('starts the fields from the chart encoding', () => {
    expect(defaultRoles(revenueSpec)).toEqual({
      x: 'year',
      y: 'revenue',
      series: 'company',
      end: '',
    });
  });

  it('starts a table from its first two plotted fields', () => {
    const table = pattern('table');
    const [x, y] = encodingFields(table);
    expect(defaultRoles(table)).toEqual({ x, y, series: '', end: '' });
  });

  it('draws a map, an arc and a composition, and falls back to bars', () => {
    expect(thumbnailKind(pattern('map'))).toBe('map');
    expect(thumbnailKind({ ...revenueSpec, mark: 'arc' } as ChartSpec)).toBe('arc');
    expect(thumbnailKind(revenueSpec)).toBe('line');
    expect(thumbnailKind({ ...revenueSpec, mark: 'rule' } as ChartSpec)).toBe('bar');
  });

  it('keeps the document around a suggestion', () => {
    const suggested: ChartSpec = {
      mark: 'bar',
      data: [{ company: 'Other', revenue: 1 }],
      encoding: {
        x: { field: 'revenue', type: 'quantitative' },
        y: { field: 'company', type: 'nominal' },
      },
      chrome: { title: 'Suggested' },
    };
    const next = suggestionSpec(revenueSpec, recommendation(suggested)) as ChartSpec;
    expect(next.mark).toBe('bar');
    expect(next.encoding.x).toEqual(suggested.encoding.x);
    expect(next.encoding.key).toEqual({ field: 'id', type: 'nominal' });
    expect(next.data).toBe(revenueSpec.data);
    expect(next.fields).toBe(revenueSpec.fields);
    expect(next.chrome).toBe(revenueSpec.chrome);
    expect(next.theme).toBe(revenueSpec.theme);
    expect(next.watermark).toBe(revenueSpec.watermark);
    expect(next.animation).toBe(revenueSpec.animation);
  });

  it('keeps a transform from the current chart', () => {
    const transform = [{ filter: { field: 'company', equal: 'Amazon' } }] as ChartSpec['transform'];
    const suggested = { ...revenueSpec, mark: 'bar', transform: undefined } as ChartSpec;
    const next = suggestionSpec({ ...revenueSpec, transform }, recommendation(suggested));
    expect(next && !('type' in next) ? next.transform : undefined).toBe(transform);
  });

  it('gives null for a suggestion the editor cannot show', () => {
    const graph = { type: 'graph', nodes: [], edges: [] } as unknown as VizSpec;
    expect(suggestionSpec(revenueSpec, recommendation(graph))).toBeNull();
  });
});

describe('pressing a gallery tile', () => {
  const roles = defaultRoles(revenueSpec);

  it('leaves the chart alone when the tile is the type in use', () => {
    expect(compositionOf(revenueSpec)).toBe('line');
    expect(pickedSpec(revenueSpec, 'line', { ...roles, y: 'company' })).toBeNull();
  });

  it('re-composes for another type, keeping the chrome', () => {
    const next = pickedSpec(revenueSpec, 'area', roles) as ChartSpec;
    expect(next.mark).toBe('area');
    expect(next.chrome).toBe(revenueSpec.chrome);
  });

  it('throws when the roles cannot make the type', () => {
    expect(() =>
      pickedSpec(revenueSpec, 'bar', { ...roles, x: 'company', y: 'company' }),
    ).toThrow();
  });

  it('gives every kind the same fit as one compositionFit call', () => {
    for (const spec of [revenueSpec, textTable])
      expect(compositionFits(spec)).toEqual(
        Object.fromEntries(compositions.map((kind) => [kind, compositionFit(kind, spec)])),
      );
  });
});

describe('the roles draft', () => {
  const basis = { x: 'year', y: 'revenue', series: 'company', end: '' };
  const draft = { ...basis, x: 'revenue' };

  it('keeps unfinished roles while the chart still has the roles they started from', () => {
    expect(currentRoles(draft, { ...basis }, basis)).toBe(draft);
  });

  it('gives way to the chart once its own roles change', () => {
    const changed = { ...basis, series: '' };
    expect(currentRoles(draft, basis, changed)).toBe(changed);
  });
});
