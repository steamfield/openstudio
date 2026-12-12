import { describe, expect, it } from 'vitest';
import { after, counter } from '../../test/fixtures/broken-recipe';
import { dataTable } from '../../test/generate/tables-custom';
import { importDelimited } from '../document';
import { tableProject } from '../new-chart';
import { prepareProject, type StudioProject } from '../project';
import { editableFilter } from './data-steps';
import type { RecipeStep } from './types';

/** Which filter the "Filter rows" control edits when a stack follows the Data filter. */

const nameIsA = {
  id: 'f1',
  owner: 'data',
  kind: 'filter',
  match: 'all',
  conditions: [{ column: 'Name', op: 'equals', value: 'A' }],
} satisfies RecipeStep;

const stackOf = (owner: 'data' | 'columns') =>
  ({
    id: 'stack',
    owner,
    kind: 'stack',
    columns: ['Apple', 'Meta'],
    key: 'company',
    value: 'revenue',
  }) satisfies RecipeStep;

function projectWith(recipe: RecipeStep[]): StudioProject {
  const table = tableProject(
    importDelimited(
      dataTable([
        { Name: 'A', Apple: '1', Meta: '2' },
        { Name: 'B', Apple: '3', Meta: '4' },
      ]).csv,
      counter('r'),
    ),
  );
  return prepareProject(table, recipe);
}

/** The recipe after the control applies a "Name is not empty" filter, as the dialog does. */
function applyFilterRows(project: StudioProject): StudioProject {
  const editing = editableFilter(project.recipe);
  return after(project, 'recipe.setFilter', {
    ...(editing && { id: editing.id }),
    match: 'all',
    conditions: [{ column: 'Name', op: 'isNotEmpty' }],
  });
}

describe('editableFilter with a stack after the Data filter', () => {
  it('keeps editing the one filter when a Columns-owned stack follows it', () => {
    let project = projectWith([nameIsA, stackOf('columns')]);
    expect(editableFilter(project.recipe)).toEqual(nameIsA);
    for (let apply = 0; apply < 3; apply++) project = applyFilterRows(project);
    expect(project.recipe.map(({ id, kind }) => [id, kind])).toEqual([
      ['f1', 'filter'],
      ['stack', 'stack'],
    ]);
    expect(project.recipe[0]).toMatchObject({
      conditions: [{ column: 'Name', op: 'isNotEmpty' }],
    });
  });

  it('offers no filter when a Data-owned stack follows it, so the control adds one after the stack', () => {
    const project = projectWith([nameIsA, stackOf('data')]);
    expect(editableFilter(project.recipe)).toBeUndefined();
    const applied = applyFilterRows(project);
    expect(applied.recipe.map(({ id, kind }) => [id, kind])).toEqual([
      ['f1', 'filter'],
      ['stack', 'stack'],
      ['phase-3-id', 'filter'],
    ]);
  });
});
