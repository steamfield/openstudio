/** Naming a clicked bar or column by its category, and anchoring a note at its measured value. */
import { applyOperation } from '@openstudio/core/operations/apply';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import type { StudioProject } from '@openstudio/core/project';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { describe, expect, it } from 'vitest';
import {
  BRANCH_ROWS,
  branchesProject,
  importedBranches,
} from '../../test/fixtures/branches-projects';
import { markAfterEdit, markFromDatum, markNoteDraft, markTargetOf } from './selected-mark';

const central = { field: 'Branch', category: 'Central' };

function edited(project: StudioProject, call: TypedOperationCall): StudioProject {
  const result = applyOperation(project, call, { now: () => 0, newId: () => 'note-1' });
  if (!result.ok) throw new Error(result.message);
  return result.project;
}

describe('markFromDatum', () => {
  it('names the clicked row by its category even when another row comes first', () => {
    expect(markFromDatum(branchesProject().spec, { Branch: 'Central', Visits: 8700 })).toEqual(
      central,
    );
  });

  it('names no mark when the label repeats', () => {
    const rows = [...BRANCH_ROWS, { Branch: 'Central', Visits: 900 }];
    expect(
      markFromDatum(importedBranches(rows).spec, { Branch: 'Central', Visits: 900 }),
    ).toBeNull();
  });

  it('names no mark on a chart with several series', () => {
    const grouped = chartProject('grouped-bar', { refine: 0 });
    const chart = grouped.spec;
    if ('type' in chart) throw new Error('Expected a chart.');
    const [row] = chart.data;
    if (!row) throw new Error('Expected rows.');
    expect(markFromDatum(chart, row)).toBeNull();
  });

  it('names no mark on a line chart', () => {
    const line = chartProject('line', { refine: 0 }).spec;
    if ('type' in line) throw new Error('Expected a chart.');
    const [row] = line.data;
    if (!row) throw new Error('Expected rows.');
    expect(markFromDatum(line, row)).toBeNull();
  });

  it('names no mark for a row without a category', () => {
    expect(markFromDatum(branchesProject().spec, { Visits: 8700 })).toBeNull();
  });
});

describe('markTargetOf', () => {
  it('reads the value and axes of a bar', () => {
    expect(markTargetOf(branchesProject().spec, central)).toEqual({
      ...central,
      value: 8700,
      categoryAxis: 'y',
      valueAxis: 'x',
      noun: 'bar',
    });
  });

  it('reads the value and axes of a column', () => {
    expect(markTargetOf(branchesProject('column').spec, central)).toEqual({
      ...central,
      value: 8700,
      categoryAxis: 'x',
      valueAxis: 'y',
      noun: 'column',
    });
  });

  it('anchors at the count drawn by an imported aggregate transform', () => {
    const chart = branchesProject().spec;
    if ('type' in chart) throw new Error('Expected a chart.');
    const target = markTargetOf(
      {
        ...chart,
        transform: [
          { aggregate: [{ op: 'count', field: 'Visits', as: 'Visits' }], groupby: ['Branch'] },
        ],
      },
      central,
    );
    expect(target).toEqual({
      ...central,
      value: 1,
      categoryAxis: 'y',
      valueAxis: 'x',
      noun: 'bar',
    });
  });

  it('still resolves once the bar is highlighted', () => {
    const highlighted = edited(branchesProject(), {
      name: 'colors.setHighlight',
      input: { values: ['Central'] },
    });
    expect(markTargetOf(highlighted.spec, central)?.value).toBe(8700);
  });

  it('resolves nothing when the row has no measured value', () => {
    const rows = BRANCH_ROWS.map((row) =>
      row.Branch === 'Central' ? { ...row, Visits: '' } : row,
    );
    expect(markTargetOf(branchesProject('bar', rows).spec, central)).toBeNull();
  });

  it('resolves nothing for a different category field', () => {
    expect(markTargetOf(branchesProject().spec, { field: 'Visits', category: '8700' })).toBeNull();
  });
});

describe('markNoteDraft', () => {
  it('anchors a bar note at the value across and the category down', () => {
    const target = markTargetOf(branchesProject().spec, central);
    if (!target) throw new Error('Expected Central.');
    expect(markNoteDraft(target, '2,000 ahead of Valley')).toEqual({
      kind: 'text',
      axis: 'x',
      x: '8700',
      y: 'Central',
      text: '2,000 ahead of Valley',
    });
  });

  it('anchors a column note at the category across and the value up', () => {
    const target = markTargetOf(branchesProject('column').spec, central);
    if (!target) throw new Error('Expected Central.');
    expect(markNoteDraft(target, 'Most visits')).toEqual({
      kind: 'text',
      axis: 'y',
      x: 'Central',
      y: '8700',
      text: 'Most visits',
    });
  });
});

describe('markAfterEdit', () => {
  it('keeps the mark through a sort', () => {
    const sorted = edited(branchesProject(), {
      name: 'sorting.setOrder',
      input: { axis: 'y', by: 'value', descending: true },
    });
    expect(markAfterEdit(central, sorted.spec)).toEqual(central);
  });

  it('drops the mark once its row is gone', () => {
    const rows = BRANCH_ROWS.filter((row) => row.Branch !== 'Central');
    expect(markAfterEdit(central, branchesProject('bar', rows).spec)).toBeNull();
  });

  it('drops the mark once its label repeats', () => {
    const rows = [...BRANCH_ROWS, { Branch: 'Central', Visits: 900 }];
    expect(markAfterEdit(central, importedBranches(rows).spec)).toBeNull();
  });

  it('keeps no mark when there was none', () => {
    expect(markAfterEdit(null, branchesProject().spec)).toBeNull();
  });
});

it('drops the selection when a window transform cannot prepare the rows', () => {
  const chart = branchesProject().spec;
  if ('type' in chart) throw new Error('Expected a chart.');
  expect(
    markAfterEdit(central, {
      ...chart,
      transform: [
        { window: [{ op: 'sum', field: 'Visits', as: 'Total' }], sort: [], frame: [2, 1] },
      ],
    }),
  ).toBeNull();
});

it('does not offer mark actions for a generated identity field', () => {
  const chart = branchesProject().spec;
  if ('type' in chart) throw new Error('Expected a chart.');
  const field = chart.encoding.key?.field;
  if (!field) throw new Error('Expected an identity field.');
  expect(
    markFromDatum(
      {
        ...chart,
        mark: 'bar',
        encoding: { x: { field: 'Visits', type: 'quantitative' }, y: { field, type: 'nominal' } },
      },
      chart.data[0],
    ),
  ).toBeNull();
});

it('does not offer a note when the category is blank', () => {
  const project = importedBranches([{ Branch: '   ', Visits: 950 }]);
  expect(markFromDatum(project.spec, project.spec.data[0])).toBeNull();
});
