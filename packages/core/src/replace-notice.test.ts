import { describe, expect, it } from 'vitest';
import { run } from '../test/fixtures/operation-assertions';
import { importDelimited } from './document';
import { tableProject } from './new-chart';
import { prepareProject, type StudioProject } from './project';
import type { RecipeStep } from './recipe/types';
import { replacedSource } from './replace-source';

/**
 * Every sentence the replace notice can say, through `replacedSource`: broken Data steps, broken
 * Columns steps, columns removed, each in its singular and plural form, and the three together.
 */

/** Row identities 1, 2 and on, so whole projects can be compared. */
function counter(): () => string {
  let id = 0;
  return () => String(++id);
}

const HEADINGS = 'year,value,Rate,Region,Note,Source,Extra';
const FIRST_ROW = '2019,1,5,North,a,x,p';
const SECOND_ROW = '2020,2,6,South,b,y,q';

/** Lines of value by year over seven columns, with `steps` in the recipe. */
function projectWith(steps: RecipeStep[]): StudioProject {
  const table = tableProject(
    importDelimited(`${HEADINGS}\n${FIRST_ROW}\n${SECOND_ROW}`, counter()),
  );
  const assignment = { labels: ['year'], values: ['value'] };
  const charted = run(table, 'chartType.choose', { type: 'line', assignment });
  if (!charted.ok) throw new Error(charted.message);
  return prepareProject(charted.project, steps);
}

/** A filter step on `column` owned by `owner`. */
function filterOn(id: string, owner: RecipeStep['owner'], column: string): RecipeStep {
  return {
    id,
    owner,
    kind: 'filter',
    match: 'all',
    conditions: [{ column, op: 'equals', value: 'x' }],
  };
}

/** The notice for replacing `project`'s data with a table that has only `headings`. */
function noticeFor(project: StudioProject, headings: string[]): string | undefined {
  const row = (n: number) => headings.map(() => String(n)).join(',');
  const imported = importDelimited(`${headings.join(',')}\n${row(2021)}\n${row(2022)}`, counter());
  return replacedSource(project, imported, {}).notice;
}

const KEPT = ['year', 'value'];

describe('the replace notice', () => {
  it('says one Data step is broken when the new data lacks the column it reads', () => {
    const project = projectWith([filterOn('f', 'data', 'Region')]);
    expect(noticeFor(project, [...KEPT, 'Rate', 'Note', 'Source', 'Extra'])).toBe(
      'The new data has no Region column. 1 recipe step is broken: remap or remove it.',
    );
  });

  it('counts the broken Data steps and names every missing column once', () => {
    const project = projectWith([
      filterOn('f', 'data', 'Region'),
      { id: 's', owner: 'data', kind: 'sort', by: [{ column: 'Rate', direction: 'ascending' }] },
      filterOn('g', 'data', 'Region'),
    ]);
    expect(noticeFor(project, [...KEPT, 'Note', 'Source', 'Extra'])).toBe(
      'The new data has no Region and Rate columns. 3 recipe steps are broken: remap or remove them.',
    );
  });

  it('says one column in Columns is missing, as RFC 05 words it', () => {
    const project = projectWith([filterOn('c', 'columns', 'Rate')]);
    expect(noticeFor(project, [...KEPT, 'Region', 'Note', 'Source', 'Extra'])).toBe(
      '1 column in Columns is missing: Rate. Choose its values again in Chart type.',
    );
  });

  it('counts the missing columns in Columns and lists them', () => {
    const project = projectWith([
      filterOn('c', 'columns', 'Rate'),
      filterOn('d', 'columns', 'Region'),
    ]);
    expect(noticeFor(project, [...KEPT, 'Note', 'Source', 'Extra'])).toBe(
      '2 columns in Columns are missing: Rate, Region. Choose their values again in Chart type.',
    );
  });

  it('says a removed column was not in the new data', () => {
    const project = projectWith([]);
    expect(noticeFor(project, [...KEPT, 'Rate', 'Region', 'Source', 'Extra'])).toBe(
      'Note was not in the new data and was removed.',
    );
  });

  it('says two or more removed columns were not in the new data', () => {
    const project = projectWith([]);
    expect(noticeFor(project, [...KEPT, 'Rate', 'Region', 'Note'])).toBe(
      'Source and Extra were not in the new data and were removed.',
    );
    expect(noticeFor(project, [...KEPT, 'Rate', 'Region'])).toBe(
      'Note, Source and Extra were not in the new data and were removed.',
    );
  });

  it('joins the Data, Columns and removed sentences in that order', () => {
    const project = projectWith([
      filterOn('f', 'data', 'Region'),
      filterOn('c', 'columns', 'Rate'),
    ]);
    expect(noticeFor(project, [...KEPT, 'Source', 'Extra'])).toBe(
      'The new data has no Region column. 1 recipe step is broken: remap or remove it. ' +
        '1 column in Columns is missing: Rate. Choose its values again in Chart type. ' +
        'Note was not in the new data and was removed.',
    );
  });

  it('says nothing when the new data has every column', () => {
    const project = projectWith([filterOn('f', 'data', 'Region')]);
    expect(noticeFor(project, HEADINGS.split(','))).toBeUndefined();
  });
});
