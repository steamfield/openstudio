import { describe, expect, it } from 'vitest';
import { brokenFilterChart, counter, westOnly } from '../test/fixtures/broken-recipe';
import { expectEdit } from '../test/fixtures/operation-assertions';
import { dataTable } from '../test/generate/tables-custom';
import { importDelimited } from './document';
import { ProjectFormatError } from './errors';
import { prepareProject, type StudioProject } from './project';
import { brokenSteps } from './recipe/broken';
import type { RecipeStep } from './recipe/types';
import { replacedSource, replacementTargets } from './replace-source';

/**
 * Which fields a replacement may feed, and how a replace restores a recipe input an earlier
 * replace dropped: the reopened "Western sales" chart, whose West filter lost Region.
 */

const AREA_ROWS = dataTable([
  { year: '2024', Area: 'West', value: '120' },
  { year: '2025', Area: 'East', value: '140' },
  { year: '2026', Area: 'West', value: '180' },
]).csv;
const BROKEN_NOTICE =
  'The new data has no Region column. 1 recipe step is broken: remap or remove it.';

/** `text` imported with row identities n1, n2 and on. */
function imported(text: string) {
  return importDelimited(text, counter('n'));
}

/** `[year, Region, value]` for each prepared row. */
function prepared(project: StudioProject): unknown[][] {
  return project.spec.data.map(({ year, Region, value }) => [year, Region, value]);
}

/** `project` with `recipe` in place of its own, as a saved file holds it, without replaying it. */
function savedWith(project: StudioProject, recipe: RecipeStep[]): StudioProject {
  return { ...project, recipe };
}

function targetNames(project: StudioProject) {
  const { paired, repairs } = replacementTargets(project, imported(AREA_ROWS), {});
  return [...paired, ...repairs].map(([field]) => field);
}

describe('replacementTargets', () => {
  it('offers the current fields and then the missing filter input, never the row identity', () => {
    expect(targetNames(brokenFilterChart())).toEqual(['year', 'value', 'Region']);
  });

  it('offers only the current fields when the recipe runs', () => {
    expect(targetNames(prepareProject(brokenFilterChart(), []))).toEqual(['year', 'value']);
  });

  it('leaves out a name only missing because an earlier summary removed it', () => {
    const summary: RecipeStep = {
      id: 'sum',
      owner: 'data',
      kind: 'summarize',
      groupby: ['year'],
      field: 'value',
      op: 'sum',
    };
    const project = savedWith(brokenFilterChart(), [summary, westOnly]);
    expect(brokenSteps(project.source, project.recipe).map(({ missing }) => missing)).toEqual([
      ['Region'],
    ]);
    expect(targetNames(project)).toEqual(['year', 'value']);
  });

  it('leaves out a name a later step derives, since supplying it would collide', () => {
    const margin: RecipeStep = {
      id: 'margin',
      owner: 'data',
      kind: 'derive',
      transform: { calculate: { op: '+', field: 'value', field2: 'value' }, as: 'Region' },
    };
    const project = savedWith(brokenFilterChart(), [westOnly, margin]);
    expect(brokenSteps(project.source, project.recipe).map(({ missing }) => missing)).toEqual([
      ['Region'],
    ]);
    expect(targetNames(project)).toEqual(['year', 'value']);
  });
});

describe('replacedSource restoring a missing recipe input', () => {
  it('maps a new column onto the missing input and prepares the chart again', () => {
    const { project, notice } = replacedSource(brokenFilterChart(), imported(AREA_ROWS), {
      Region: 'Area',
    });
    expect(notice).toBeUndefined();
    expect(project.source).toEqual([
      { _rowId: 'n1', year: '2024', value: 120, Region: 'West' },
      { _rowId: 'n2', year: '2025', value: 140, Region: 'East' },
      { _rowId: 'n3', year: '2026', value: 180, Region: 'West' },
    ]);
    expect(project.sourceColumns?.map(({ key }) => key)).toEqual(['year', 'value', 'Region']);
    expect(project.sourceFields?.Region).toEqual({ type: 'text' });
    expect(brokenSteps(project.source, project.recipe)).toEqual([]);
    expect(prepared(project)).toEqual([
      ['2024', 'West', 120],
      ['2026', 'West', 180],
    ]);
  });

  it('restores the input from a new column with its own name', () => {
    const text = AREA_ROWS.replace('Area', 'Region');
    const { project, notice } = replacedSource(brokenFilterChart(), imported(text), {});
    expect(notice).toBeUndefined();
    expect(prepared(project)).toEqual([
      ['2024', 'West', 120],
      ['2026', 'West', 180],
    ]);
  });

  it('keeps the step broken and the previous rows when nothing feeds the input', () => {
    const chart = brokenFilterChart();
    const { project, notice } = replacedSource(chart, imported(AREA_ROWS), {});
    expect(notice).toBe(BROKEN_NOTICE);
    expect(project.source).toEqual([
      { _rowId: 'n1', year: '2024', value: 120 },
      { _rowId: 'n2', year: '2025', value: 140 },
      { _rowId: 'n3', year: '2026', value: 180 },
    ]);
    expect(project.recipe).toEqual(chart.recipe);
    // The kept West rows lose the column the source no longer has.
    expect(project.spec.data).toEqual(
      chart.spec.data.map(({ Region: _gone, ...row }: Record<string, unknown>) => row),
    );
  });

  it('ignores a mapping for a field that is neither current nor a missing input', () => {
    const chart = brokenFilterChart();
    const unmapped = replacedSource(chart, imported(AREA_ROWS), {});
    expect(replacedSource(chart, imported(AREA_ROWS), { Bogus: 'Area' })).toEqual(unmapped);
  });

  it('ignores a mapping onto a name an earlier step removes', () => {
    const summary: RecipeStep = {
      id: 'sum',
      owner: 'data',
      kind: 'summarize',
      groupby: ['year'],
      field: 'value',
      op: 'sum',
    };
    const project = savedWith(brokenFilterChart(), [summary, westOnly]);
    const { project: replaced } = replacedSource(project, imported(AREA_ROWS), { Region: 'Area' });
    expect(replaced.source).toEqual([
      { _rowId: 'n1', year: '2024', value: 120 },
      { _rowId: 'n2', year: '2025', value: 140 },
      { _rowId: 'n3', year: '2026', value: 180 },
    ]);
  });

  it('refuses a mapping that feeds the input from a column another field already takes', () => {
    expect(() =>
      replacedSource(brokenFilterChart(), imported(AREA_ROWS), { Region: 'value' }),
    ).toThrow(new ProjectFormatError('Map each existing field to a different replacement column.'));
  });

  it('leaves the input absent when its own heading is mapped to another field', () => {
    const text = 'year,Region\n2024,7\n2025,8';
    const { project, notice } = replacedSource(brokenFilterChart(), imported(text), {
      value: 'Region',
    });
    expect(notice).toBe(BROKEN_NOTICE);
    expect(project.source).toEqual([
      { _rowId: 'n1', year: '2024', value: 7 },
      { _rowId: 'n2', year: '2025', value: 8 },
    ]);
  });

  it('applies through data.replaceData as one Replace data step', () => {
    const chart = brokenFilterChart();
    const input = { imported: imported(AREA_ROWS), mapping: { Region: 'Area' } };
    expectEdit(
      chart,
      { name: 'data.replaceData', input },
      replacedSource(chart, input.imported, input.mapping).project,
      'Replace data',
    );
  });
});

it('never suggests a field a later stack generates for its labels', () => {
  const stack: RecipeStep = {
    id: 'years',
    owner: 'data',
    kind: 'stack',
    columns: ['year', 'value'],
    key: 'Region',
    value: 'Sales',
  };
  expect(targetNames(savedWith(brokenFilterChart(), [westOnly, stack]))).toEqual(['year', 'value']);
});

it('excludes reserved column names from the repair choices', () => {
  const filter: RecipeStep = {
    ...westOnly,
    conditions: [{ column: 'constructor', op: 'equals', value: 'West' }],
  };
  expect(targetNames(savedWith(brokenFilterChart(), [filter]))).toEqual(['year', 'value']);
});

it('restores a valid heading even when it shares a name with a method on Object', () => {
  const filter: RecipeStep = {
    ...westOnly,
    conditions: [{ column: 'toString', op: 'equals', value: 'West' }],
  };
  const chart = savedWith(brokenFilterChart(), [filter]);
  const result = replacedSource(chart, imported(AREA_ROWS), {});
  expect(brokenSteps(result.project.source, result.project.recipe)).toEqual([
    { step: filter, missing: ['toString'], taken: [] },
  ]);
  const restored = replacedSource(chart, imported(AREA_ROWS.replace('Area', 'toString')), {});
  expect(restored.project.spec.data.map((row) => row.value)).toEqual([120, 180]);
});
