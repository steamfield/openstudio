/** Helpers and fixtures shared by the derive operations tests beside it. */
import type { DataRow } from '@opendata-ai/openchart-core';
import { expect } from 'vitest';
import { run } from '../../test/fixtures/operation-assertions';
import { dataTable, tableSpec } from '../../test/generate/tables-custom';
import { recordOperation, undoHistory, undoLabel } from '../history';
import { newProject, prepareProject, type StudioProject } from '../project';
import type { DeriveTransform, RecipeStep } from '../recipe/types';

export const rows = dataTable([
  { Date: '2024-01-01', Region: 'West', Rate: 10, Cost: 2 },
  { Date: '2024-02-01', Region: 'West', Rate: 30, Cost: 6 },
  { Date: '2024-03-01', Region: 'East', Rate: 20, Cost: 4 },
]).rows.map((row) => {
  // The expected calculation needs numeric readings.
  if (typeof row.Rate !== 'number' || typeof row.Cost !== 'number')
    throw new Error('Expected numeric fixture readings.');
  return { ...row, Rate: row.Rate, Cost: row.Cost };
});

export const table = newProject(tableSpec(rows));

export const calculation: DeriveTransform = {
  calculate: { op: '-', field: 'Rate', field2: 'Cost' },
  as: 'Margin',
};

export const first: Extract<RecipeStep, { kind: 'derive' }> = {
  id: 'first',
  owner: 'data',
  kind: 'derive',
  transform: calculation,
};

/** Assert the complete operation result and the history entry used by Undo. */
export function expectDerived(
  start: StudioProject,
  transform: DeriveTransform,
  recipe: RecipeStep[],
  data: DataRow[],
  label: string,
  options: { id?: string; notice?: string } = {},
): StudioProject {
  const result = run(start, 'recipe.derive', {
    transform,
    ...(options.id === undefined ? {} : { id: options.id }),
  });
  const project = prepareProject(start, recipe);
  expect(project.spec.data).toEqual(data);
  expect(result).toEqual({
    ok: true,
    project,
    label,
    ...(options.notice === undefined ? {} : { notice: options.notice }),
  });
  if (!result.ok) throw new Error(result.message);
  const history = recordOperation(
    { past: [], present: start, future: [] },
    result.project,
    result.label,
  );
  expect(undoLabel(history)).toBe(label);
  expect(undoHistory(history)).toEqual({ past: [], present: start, future: [{ project, label }] });
  return result.project;
}
