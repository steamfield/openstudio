/** Cross-step placement through the public recipe operations. */

import { expect, it } from 'vitest';
import { counter } from '../../test/fixtures/broken-recipe';
import { run } from '../../test/fixtures/operation-assertions';
import { importDelimited } from '../document';
import { tableProject } from '../new-chart';
import { prepareProject } from '../project';
import type { RecipeStep } from './types';

const filter: RecipeStep = {
  id: 'filter',
  owner: 'data',
  kind: 'filter',
  match: 'all',
  conditions: [{ column: 'Region', op: 'equals', value: 'West' }],
};
const columnsStack: RecipeStep = {
  id: 'columns-stack',
  owner: 'columns',
  kind: 'stack',
  columns: ['North', 'South'],
  key: 'region',
  value: 'amount',
};
const summary: RecipeStep = {
  id: 'summary',
  owner: 'data',
  kind: 'summarize',
  groupby: ['Region'],
  field: 'amount',
  op: 'sum',
};

it('adds a Data stack after the filter and before the Columns stack and summary', () => {
  const table = tableProject(
    importDelimited('Region,Sales,Profit,North,South\nWest,10,2,3,4\nEast,20,5,6,7', counter('r')),
  );
  const project = prepareProject(table, [filter, columnsStack, summary]);
  const result = run(project, 'recipe.stack', {
    columns: ['Sales', 'Profit'],
    key: 'metric',
    value: 'value',
  });
  if (!result.ok) throw new Error(result.message);
  expect(result.project.recipe.map((step) => step.id)).toEqual([
    'filter',
    'phase-3-id',
    'columns-stack',
    'summary',
  ]);
  expect(result.label).toBe('Stack 2 columns into metric / value');
  expect(result.project.spec.data).toEqual([
    {
      Region: 'West',
      amount: 14,
      _studioGroup: JSON.stringify([
        { aggregate: [{ field: 'amount', op: 'sum', as: 'amount' }], groupby: ['Region'] },
        [['string', 'West']],
      ]),
    },
  ]);
});
