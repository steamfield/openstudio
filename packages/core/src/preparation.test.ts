import { expect, it } from 'vitest';
import { brokenFilterChart } from '../test/fixtures/broken-recipe';
import { preparationProblem, requireCurrentRows } from './preparation';

it('explains a derived output collision without treating it as a missing input', () => {
  const project = brokenFilterChart();
  project.recipe = [
    {
      id: 'derived',
      owner: 'data',
      kind: 'derive',
      transform: { calculate: { op: '+', field: 'value', field2: 'value' }, as: 'year' },
    },
  ];
  const message =
    'Showing previous data. The derived column year already exists. Repair the recipe before using these rows.';
  expect(preparationProblem(project)).toBe(message);
  expect(() => requireCurrentRows(project)).toThrow(message);
});

it('does not name a missing column marked as a source identity', () => {
  const project = brokenFilterChart();
  project.sourceFields = { ...project.sourceFields, Region: { role: 'identity' } };
  expect(preparationProblem(project)).toBe(
    'Showing previous data. Filter needs a row identifier. Repair the recipe before using these rows.',
  );
});
