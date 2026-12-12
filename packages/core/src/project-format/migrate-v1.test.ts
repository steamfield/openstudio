import type { Annotation, ChartSpec } from '@opendata-ai/openchart-core';
import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
import { describe, expect, it } from 'vitest';
import { v1Fixture, v1Fixtures } from '../../test/fixtures/v1-fixtures';
import { chartOf } from '../spec-kind';
import { migrateV1 } from './migrate-v1';
import { APP_VERSION } from './version';

/** Every version 1 file cd70c7e wrote migrates to version 2 and draws the same chart. */

const RENDER = { idPrefix: 'fixture', width: 640, height: 400 } as const;
it('finds the version 1 project fixtures it migrates', () => {
  expect(v1Fixtures.map((fixture) => fixture.name)).toEqual(Object.keys(CHART_TYPE_BY_FIXTURE));
});

/** The chart type each version 1 fixture opens as. */
const CHART_TYPE_BY_FIXTURE: Record<string, string> = {
  change: 'range',
  composition: 'stacked-area',
  distribution: 'dot',
  filtered: 'line',
  line: 'line',
  map: 'map',
  narrative: 'line',
  ranking: 'bar',
  summarized: 'table',
  table: 'table',
};

/** The recipe each version 1 fixture with a preparation opens with; every other fixture has none. */
const RECIPE_BY_FIXTURE: Record<string, unknown[]> = {
  filtered: [
    {
      id: 'v1-filter',
      owner: 'data',
      kind: 'filter',
      match: 'all',
      conditions: [{ column: 'company', op: 'equals', value: 'Amazon' }],
    },
  ],
  summarized: [
    {
      id: 'v1-summary',
      owner: 'data',
      kind: 'summarize',
      groupby: ['place'],
      field: 'value',
      op: 'sum',
    },
  ],
};

// The renderer writes an annotation's id as an attribute; migration adds ids and nothing else.
const ANNOTATION_ID_ATTRIBUTE = / data-annotation-id="[^"]*"/g;

/** `value` and everything inside it frozen, so any mutation throws. */
function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

/** The line fixture with `annotations` on its chart. */
function annotatedLine(annotations: Annotation[]) {
  const line = structuredClone(v1Fixture('line').value);
  return { ...line, spec: { ...line.spec, annotations } as ChartSpec };
}

const note = (text: string, id?: string): Annotation =>
  ({ type: 'text', x: '2021-01-01', y: 300, text, ...(id ? { id } : {}) }) as Annotation;

describe('migrating a version 1 file that hits a bug', () => {
  it('rethrows the original error instead of calling it an upgrade failure', () => {
    const value = structuredClone(v1Fixture('line').value);
    Object.defineProperty(value, 'spec', {
      enumerable: true,
      get() {
        throw new TypeError('a bug in the reader');
      },
    });
    expect(() => migrateV1(value)).toThrow(TypeError);
  });
});

describe('migrating version 1', () => {
  it.each(
    v1Fixtures.map((fixture) => [fixture.name, fixture] as const),
  )('migrates the %s fixture', (name, fixture) => {
    const project = migrateV1(deepFreeze(structuredClone(fixture.value)));
    const { preparation: _preparation, version: _version, ...kept } = fixture.value;
    // The chart type and recipe are literals: deriving them with the code under test would be circular.
    expect(project).toEqual({
      ...kept,
      version: 2,
      writtenBy: APP_VERSION,
      chartType: CHART_TYPE_BY_FIXTURE[name],
      recipe: RECIPE_BY_FIXTURE[name] ?? [],
    });
  });

  it.each(
    v1Fixtures
      .filter((fixture) => chartOf(fixture.value.spec))
      .map((fixture) => [fixture.name, fixture] as const),
  )('draws the %s chart identically after migration', (_name, fixture) => {
    const before = renderStaticSVG(fixture.value.spec as ChartSpec, RENDER);
    const after = renderStaticSVG(migrateV1(fixture.value).spec as ChartSpec, RENDER);
    expect(after.replace(ANNOTATION_ID_ATTRIBUTE, '')).toBe(before);
  });

  it('turns the filtered fixture’s filter into the v1-filter step', () => {
    expect(migrateV1(v1Fixture('filtered').value).recipe).toEqual([
      {
        id: 'v1-filter',
        owner: 'data',
        kind: 'filter',
        match: 'all',
        conditions: [{ column: 'company', op: 'equals', value: 'Amazon' }],
      },
    ]);
  });

  it('turns the summarized fixture’s summary into the v1-summary step', () => {
    expect(migrateV1(v1Fixture('summarized').value).recipe).toEqual([
      {
        id: 'v1-summary',
        owner: 'data',
        kind: 'summarize',
        groupby: ['place'],
        field: 'value',
        op: 'sum',
      },
    ]);
  });
});

describe('migrating annotations', () => {
  it('numbers annotations without an id by their 1-based position', () => {
    const spec = migrateV1(annotatedLine([note('Peak'), note('Dip'), note('Rise')]))
      .spec as ChartSpec;
    expect(spec.annotations?.map((annotation) => annotation.id)).toEqual([
      'annotation-1',
      'annotation-2',
      'annotation-3',
    ]);
  });

  it('keeps existing ids and never gives two annotations the same one', () => {
    const spec = migrateV1(annotatedLine([note('Kept', 'annotation-2'), note('Dip'), note('Rise')]))
      .spec as ChartSpec;
    expect(spec.annotations?.map((annotation) => annotation.id)).toEqual([
      'annotation-2',
      'annotation-3',
      'annotation-4',
    ]);
  });

  it('skips an id a later annotation already holds', () => {
    const spec = migrateV1(annotatedLine([note('Peak'), note('Dip'), note('Kept', 'annotation-2')]))
      .spec as ChartSpec;
    expect(spec.annotations?.map((annotation) => annotation.id)).toEqual([
      'annotation-1',
      'annotation-3',
      'annotation-2',
    ]);
  });

  it('changes nothing else about an annotation and draws it in the same place', () => {
    const file = annotatedLine([note('Peak')]);
    const spec = migrateV1(deepFreeze(file)).spec as ChartSpec;
    expect(spec.annotations).toEqual([{ ...note('Peak'), id: 'annotation-1' }]);
    const before = renderStaticSVG(file.spec, RENDER);
    expect(renderStaticSVG(spec, RENDER).replace(ANNOTATION_ID_ATTRIBUTE, '')).toBe(before);
  });
});
