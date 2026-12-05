/** Recipe dependency and held-output checks through the operation registry. */
import { expect, it } from 'vitest';
import { expectEdit, run } from '../../test/fixtures/operation-assertions';
import { newProject, prepareProject, type StudioProject } from '../project';
import { brokenSteps } from '../recipe/broken';
import type { RecipeStep } from '../recipe/types';
import type { OperationName } from './types';
import { OperationRefusedError } from './types';

const rows = [
  { Region: 'West', Rate: 10, Cost: 2 },
  { Region: 'East', Rate: 20, Cost: 4 },
];
const base = newProject({
  type: 'table',
  data: rows,
  columns: Object.keys(rows[0]).map((key) => ({ key })),
});
const margin: RecipeStep = {
  id: 'margin',
  owner: 'data',
  kind: 'derive',
  transform: { calculate: { op: '-', field: 'Rate', field2: 'Cost' }, as: 'Margin' },
};
const running: RecipeStep = {
  id: 'running',
  owner: 'data',
  kind: 'derive',
  transform: { window: [{ op: 'cumsum', field: 'Margin', as: 'Run' }], sort: [] },
};
const sorted: RecipeStep = {
  id: 'sort',
  owner: 'data',
  kind: 'sort',
  by: [{ column: 'Run', direction: 'descending' }],
};

function expectRefusal(start: StudioProject, name: OperationName, input: unknown, message: string) {
  const before = structuredClone(start);
  const result = run(start, name, input);
  expect(result).toEqual({ ok: false, reason: 'refused', message });
  expect(result.ok ? undefined : result.cause?.constructor).toBe(OperationRefusedError);
  expect(start).toEqual(before);
}

it.each([
  ['data.renameColumn', { column: 'Region', name: 'Margin' }],
  ['data.addColumn', { name: 'Margin' }],
] satisfies [OperationName, unknown][])('refuses %s taking a recipe output name', (name, input) => {
  expectRefusal(
    prepareProject(base, [margin]),
    name,
    input,
    'Margin is written by the recipe step “Derived: Margin = Rate − Cost”. Choose another name.',
  );
});

it('allows a source heading similar to a recipe output name', () => {
  const start = prepareProject(base, [margin]);
  const result = run(start, 'data.renameColumn', { column: 'Region', name: 'Margins' });
  const renamed = (columns: typeof start.sourceColumns) =>
    columns?.map((column) => (column.key === 'Region' ? { ...column, key: 'Margins' } : column));
  expect(result).toEqual({
    ok: true,
    label: 'Rename Region to Margins',
    project: {
      ...start,
      source: rows.map(({ Region, ...row }) => ({ Margins: Region, ...row })),
      sourceColumns: renamed(start.sourceColumns),
      columns: { Margins: { importedAs: 'Region' } },
      spec: {
        ...start.spec,
        columns: [
          ...(renamed(base.sourceColumns) ?? []),
          { key: 'Margin', label: 'Margin', sortable: true },
        ],
        data: rows.map(({ Region, ...row }) => ({
          Margins: Region,
          ...row,
          Margin: Number(row.Rate) - Number(row.Cost),
        })),
      },
    },
  });
});

function heldChain(): StudioProject {
  const prepared = prepareProject(base, [margin, running]);
  return prepareProject(
    {
      ...prepared,
      source: rows.map(({ Cost: _gone, ...row }) => row),
    },
    prepared.recipe,
  );
}

it('adds a derive beside a held broken writer and its dependent reader', () => {
  const start = heldChain();
  const transform = { calculate: { op: '*' as const, field: 'Rate', value: 2 }, as: 'Double' };
  const next = [
    ...start.recipe,
    { id: 'phase-3-id', owner: 'data' as const, kind: 'derive' as const, transform },
  ];
  expect(brokenSteps(start.source, start.recipe)).toEqual([
    { step: margin, missing: ['Cost'], taken: [] },
  ]);
  expectEdit(
    start,
    { name: 'recipe.derive', input: { transform } },
    { ...start, recipe: next },
    'Add the step “Derived: Double = Rate × 2”',
  );
  expect(start.spec.data).toEqual([
    { Region: 'West', Rate: 10, Cost: 2, Margin: 8, Run: 8 },
    { Region: 'East', Rate: 20, Cost: 4, Margin: 16, Run: 24 },
  ]);
});

it.each([
  [
    'recipe.setFilter',
    { match: 'all', conditions: [{ column: 'Region', op: 'equals', value: 'West' }] },
    'Filter rows: Region = West',
  ],
  ['data.setPreparation', { filter: { field: 'Region', value: 'West' } }, 'Filter to Region West'],
] satisfies [
  OperationName,
  unknown,
  string,
][])('applies %s beside a held broken writer and its reader', (name, input, label) => {
  const start = heldChain();
  const step: RecipeStep = {
    id: 'phase-3-id',
    owner: 'data',
    kind: 'filter',
    match: 'all',
    conditions: [{ column: 'Region', op: 'equals', value: 'West' }],
  };
  expectEdit(start, { name, input }, { ...start, recipe: [step, ...start.recipe] }, label);
});

it('refuses a new derive with a missing read beside held broken steps', () => {
  const start = heldChain();
  const result = run(start, 'recipe.derive', {
    transform: { calculate: { op: '+', field: 'Missing', value: 0 }, as: 'Copy' },
  });
  expect(result).toEqual({
    ok: false,
    reason: 'refused',
    message:
      'Missing is missing. Derived steps read only columns that exist at their place in the recipe.',
  });
});

it('refuses removing an output used by a later derive', () => {
  expectRefusal(
    prepareProject(base, [margin, running]),
    'recipe.removeStep',
    { id: 'margin' },
    'Margin is used by the recipe step “Derived: running total of Margin”. Remove that step first.',
  );
});

it('refuses removing an output used by a tail sort before checking order', () => {
  expectRefusal(
    prepareProject(base, [margin, running, sorted]),
    'recipe.removeStep',
    { id: 'running' },
    'Run is used by the recipe step “Sorted: Run, largest first”. Remove that step first.',
  );
});

it('refuses renaming an output used by a later step', () => {
  expectRefusal(
    prepareProject(base, [margin, running]),
    'recipe.derive',
    {
      id: 'margin',
      transform: { calculate: { op: '-', field: 'Rate', field2: 'Cost' }, as: 'Profit' },
    },
    'Margin is used by the recipe step “Derived: running total of Margin”. Remove that step first.',
  );
});

it('removes an unread derive output', () => {
  expectEdit(
    prepareProject(base, [margin]),
    { name: 'recipe.removeStep', input: { id: 'margin' } },
    prepareProject(prepareProject(base, [margin]), []),
    'Remove the step “Derived: Margin = Rate − Cost”',
  );
});

it('renames a summarized column to its own name', () => {
  const summarized = run(base, 'data.setSummary', {
    groupby: ['Region'],
    field: 'Rate',
    op: 'sum',
  });
  if (!summarized.ok) throw new Error(summarized.message);
  const result = run(summarized.project, 'data.renameColumn', { column: 'Rate', name: 'Rate ' });
  expect(result).toEqual({ ok: true, label: 'Rename Rate to Rate', project: summarized.project });
});

it('checks a step moved above a held step it no longer leaves broken', () => {
  const start = heldChain();
  const added = run(start, 'recipe.derive', {
    transform: { window: [{ op: 'lag', field: 'Region', as: 'Cost' }], sort: [] },
  });
  if (!added.ok) throw new Error(added.message);
  const lag = added.project.recipe.at(-1);
  expect(run(added.project, 'recipe.moveStep', { id: lag?.id, to: 0 })).toEqual({
    ok: false,
    reason: 'refused',
    message: 'Cost must be a number column for this derived step.',
  });
});
