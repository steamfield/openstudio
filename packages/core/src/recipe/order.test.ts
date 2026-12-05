/** Cross-step placement through the public recipe operations. */

import { expect, it } from 'vitest';
import { counter } from '../../test/fixtures/broken-recipe';
import { run } from '../../test/fixtures/operation-assertions';
import { importDelimited } from '../document';
import { ProjectFormatError } from '../errors';
import { tableProject } from '../new-chart';
import { withSortStep } from '../operations/recipe-steps';
import { prepareProject } from '../project';
import { withColumnsStack } from './columns-stack';
import {
  checkStepOrder,
  columnsStackInsertIndex,
  DERIVE_TAIL,
  dataStackInsertIndex,
  deriveInsertIndex,
  filterInsertIndex,
  moveRefusal,
  reshapesRows,
  sortInsertIndex,
  summaryInsertIndex,
} from './order';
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

const derive: RecipeStep = {
  id: 'derive',
  owner: 'data',
  kind: 'derive',
  transform: { calculate: { op: '+', field: 'amount', value: 1 }, as: 'adjusted' },
};
const derive2: RecipeStep = { ...derive, id: 'derive2' };
const derivedSort: RecipeStep = {
  id: 'sort',
  owner: 'data',
  kind: 'sort',
  by: [{ column: 'adjusted', direction: 'ascending' }],
};

it('places each insertion before a derive tail except a sort on its output', () => {
  const base = [filter, columnsStack, summary];
  const tail = [...base, derive];
  const ids = (recipe: RecipeStep[], index: number) =>
    recipe.toSpliced(index, 0, { ...filter, id: 'new' }).map((step) => step.id);
  expect(
    [summaryInsertIndex, filterInsertIndex, columnsStackInsertIndex, dataStackInsertIndex].map(
      (index) => ids(tail, index(tail)),
    ),
  ).toEqual([
    ['filter', 'columns-stack', 'new', 'summary', 'derive'],
    ['filter', 'new', 'columns-stack', 'summary', 'derive'],
    ['filter', 'columns-stack', 'new', 'summary', 'derive'],
    ['filter', 'new', 'columns-stack', 'summary', 'derive'],
  ]);
  expect(
    [summaryInsertIndex, filterInsertIndex, columnsStackInsertIndex, dataStackInsertIndex].map(
      (index) => ids(base, index(base)),
    ),
  ).toEqual([
    ['filter', 'columns-stack', 'new', 'summary'],
    ['filter', 'new', 'columns-stack', 'summary'],
    ['filter', 'columns-stack', 'new', 'summary'],
    ['filter', 'new', 'columns-stack', 'summary'],
  ]);
  expect(ids([filter, derive], sortInsertIndex([filter, derive], derivedSort.by, []))).toEqual([
    'filter',
    'derive',
    'new',
  ]);
  expect(
    ids(
      [filter, derive],
      sortInsertIndex([filter, derive], [{ column: 'Region', direction: 'ascending' }], []),
    ),
  ).toEqual(['filter', 'new', 'derive']);
  expect(ids([filter], sortInsertIndex([filter], derivedSort.by, []))).toEqual(['filter', 'new']);
  expect(ids(tail, deriveInsertIndex(tail))).toEqual([
    'filter',
    'columns-stack',
    'summary',
    'derive',
    'new',
  ]);
});

it('allows derive moves within the tail after a Columns stack', () => {
  expect(moveRefusal([columnsStack, summary, derive, derive2], 'derive2', 2)).toBeUndefined();
  expect(moveRefusal([columnsStack, summary, derive, derive2], 'derive', 3)).toBeUndefined();
  expect(moveRefusal([columnsStack, derive, derive2], 'derive2', 1)).toBeUndefined();
});

it('refuses moves crossing the derive boundary but allows a sort on an earlier output', () => {
  expect(moveRefusal([filter, derive, derive2], 'filter', 2)).toBe(DERIVE_TAIL);
  expect(moveRefusal([filter, derive, derive2], 'derive', 0)).toBe(DERIVE_TAIL);
  expect(moveRefusal([derivedSort, derive], 'sort', 1)).toBeUndefined();
  expect(moveRefusal([derivedSort, derive], 'derive', 0)).toBe(DERIVE_TAIL);
  expect(moveRefusal([derive, derivedSort], 'sort', 0)).toBeUndefined();
  expect(moveRefusal([derive, derivedSort], 'derive', 1)).toBe(DERIVE_TAIL);
});

it('checks the entire tail and recognizes derive as reshaping rows', () => {
  expect(() => checkStepOrder([derive, filter])).toThrowError(new ProjectFormatError(DERIVE_TAIL));
  expect(() => checkStepOrder([filter, derive, derivedSort])).not.toThrow();
  expect(() =>
    checkStepOrder([
      derive,
      { ...derivedSort, by: [{ column: 'Region', direction: 'ascending' }] },
    ]),
  ).toThrowError(new ProjectFormatError(DERIVE_TAIL));
  expect(reshapesRows([filter, derive])).toBe(true);
  expect(reshapesRows([filter])).toBe(false);
});

it('keeps each insert ahead of a tail when no summary or Columns stack exists', () => {
  const recipe = [filter, derive];
  const indexes = [
    summaryInsertIndex,
    filterInsertIndex,
    columnsStackInsertIndex,
    dataStackInsertIndex,
  ];
  expect(
    indexes.map((index) =>
      recipe.toSpliced(index(recipe), 0, { ...filter, id: 'new' }).map((step) => step.id),
    ),
  ).toEqual([
    ['filter', 'new', 'derive'],
    ['filter', 'new', 'derive'],
    ['filter', 'new', 'derive'],
    ['filter', 'new', 'derive'],
  ]);
});

it('treats a derive as reshaping without a summary or stack', () => {
  expect(reshapesRows([filter, derive])).toBe(true);
  expect(reshapesRows([filter])).toBe(false);
});

it('places sort and Columns stack callers before the tail', () => {
  expect(
    withSortStep(
      [filter, derive],
      [{ column: 'Region', direction: 'ascending' }],
      () => 'sort',
    ).map((step) => step.id),
  ).toEqual(['filter', 'sort', 'derive']);
  expect(
    withSortStep([filter, derive], derivedSort.by, () => 'sort').map((step) => step.id),
  ).toEqual(['filter', 'derive', 'sort']);
  expect(withColumnsStack([filter, derive], columnsStack).map((step) => step.id)).toEqual([
    'filter',
    'columns-stack',
    'derive',
  ]);
});
