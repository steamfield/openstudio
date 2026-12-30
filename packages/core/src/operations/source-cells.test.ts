import { describe, expect, it } from 'vitest';
import { referencePatterns } from '../../samples/patterns';
import { counter } from '../../test/fixtures/broken-recipe';
import { expectBadInput, expectEdit, run } from '../../test/fixtures/operation-assertions';
import { dataTable } from '../../test/generate/tables-custom';
import { importDelimited } from '../document';
import { tableProject } from '../new-chart';
import { newProject, prepareProject, type StudioProject } from '../project';
import { applyOperation } from './apply';
import type { OperationContext } from './types';

const original = tableProject(
  importDelimited(
    dataTable([
      { country: 'Japan', value: '84.7' },
      { country: 'Brazil', value: '75.8' },
    ]).csv,
    counter(),
  ),
);

describe('data.setCells for one cell', () => {
  it('writes the value read in the column’s format and names the cell', () => {
    const source = [original.source[0], { ...original.source[1], value: 90.5 }];
    expectEdit(
      original,
      { name: 'data.setCells', input: { start: { row: 1, column: 'value' }, cells: [['90.5']] } },
      prepareProject({ ...original, source }, original.recipe),
      'Edit value, row 2',
    );
  });

  it.each([
    ['1,250', 1250],
    ['$1,250.5', 1250.5],
    ['12.5%', 12.5],
  ] as const)('reads %s like a pasted number', (text, value) => {
    const source = [{ ...original.source[0], value }, original.source[1]];
    expectEdit(
      original,
      { name: 'data.setCells', input: { start: { row: 0, column: 'value' }, cells: [[text]] } },
      prepareProject({ ...original, source }, original.recipe),
      'Edit value, row 1',
    );
  });

  it('refuses text that does not read in the column, with the cell sentence', () => {
    expect(
      run(original, 'data.setCells', {
        start: { row: 0, column: 'value' },
        cells: [['not a number']],
      }),
    ).toMatchObject({
      ok: false,
      reason: 'refused',
      message: "“not a number” isn't a number. value reads numbers like 1234.5.",
    });
  });

  it('refuses an edit to the row identity column', () => {
    const before = structuredClone(original);
    expect(
      run(original, 'data.setCells', { start: { row: 0, column: '_rowId' }, cells: [['9']] }),
    ).toMatchObject({
      ok: false,
      reason: 'refused',
      message: 'This column is set by the import and can’t be edited. Edit another column instead.',
    });
    expect(original).toEqual(before);
  });

  it.each([
    ['cells that are not text', { start: { row: 0, column: 'value' }, cells: [[1]] }, 'cells'],
    ['a negative row', { start: { row: -1, column: 'value' }, cells: [['1']] }, 'start.row'],
  ])('refuses %s as input naming the field', (_, input, field) => {
    expectBadInput(original, 'data.setCells', input, field);
  });
});

/** Identities new1, new2 and on, so rows a call adds can be compared whole. */
function newIds(): OperationContext {
  let id = 0;
  return { now: () => 0, newId: () => `new${++id}` };
}

function setCells(
  project: StudioProject,
  start: { row: number; column: string },
  cells: string[][],
) {
  const before = structuredClone(project);
  const result = applyOperation(
    project,
    { name: 'data.setCells', input: { start, cells } },
    newIds(),
  );
  expect(project).toEqual(before);
  return result;
}

const people = tableProject(
  importDelimited(
    dataTable([
      { name: 'Ada', age: '36', city: 'Lyon' },
      { name: 'Bo', age: '41', city: 'Oslo' },
      { name: 'Cy', age: '29', city: 'Rome' },
      { name: 'Di', age: '52', city: 'Kyiv' },
    ]).csv,
    counter(),
  ),
);

describe('data.setCells for a block', () => {
  it('writes every cell of a block inside the table in one step, each read in its column', () => {
    const result = setCells(people, { row: 1, column: 'age' }, [
      ['40', 'Bergen'],
      ['30', 'Milan'],
    ]);
    const source = [
      people.source[0],
      { ...people.source[1], age: 40, city: 'Bergen' },
      { ...people.source[2], age: 30, city: 'Milan' },
      people.source[3],
    ];
    expect(result).toEqual({
      ok: true,
      project: prepareProject({ ...people, source }, people.recipe),
      label: 'Paste 4 cells',
    });
  });

  it('labels a block of empty text "Clear 4 cells" and stores each cell as empty', () => {
    const result = setCells(people, { row: 0, column: 'age' }, [
      ['', ''],
      ['', ''],
    ]);
    const source = [
      { ...people.source[0], age: null, city: null },
      { ...people.source[1], age: null, city: null },
      people.source[2],
      people.source[3],
    ];
    expect(result).toEqual({
      ok: true,
      project: prepareProject({ ...people, source }, people.recipe),
      label: 'Clear 4 cells',
    });
  });

  it('adds rows with new identity values for cells past the last row, empty where the block has no cell', () => {
    const result = setCells(people, { row: 3, column: 'name' }, [
      ['Di2', '53'],
      ['Ed'],
      ['Flo', '', 'Rio'],
    ]);
    if (!result.ok) throw new Error(result.message);
    expect(result.label).toBe('Paste 6 cells');
    expect(result.project.source.slice(3)).toEqual([
      { ...people.source[3], name: 'Di2', age: 53 },
      { _rowId: 'new1', name: 'Ed', age: null, city: null },
      { _rowId: 'new2', name: 'Flo', age: null, city: 'Rio' },
    ]);
  });

  it('adds columns named "Column N" for cells past the last column, empty in the rows the block does not reach', () => {
    const result = setCells(people, { row: 1, column: 'city' }, [
      ['Bergen', 'x', 'y'],
      ['Milan', 'z', 'w'],
    ]);
    if (!result.ok) throw new Error(result.message);
    expect(result.project.source).toEqual([
      { ...people.source[0], 'Column 4': null, 'Column 5': null },
      { ...people.source[1], city: 'Bergen', 'Column 4': 'x', 'Column 5': 'y' },
      { ...people.source[2], city: 'Milan', 'Column 4': 'z', 'Column 5': 'w' },
      { ...people.source[3], 'Column 4': null, 'Column 5': null },
    ]);
  });

  it('refuses the whole block when one value does not read, naming that value', () => {
    const result = setCells(people, { row: 0, column: 'age' }, [
      ['37', 'Paris'],
      ['41x', 'Oslo2'],
      ['also bad', 'Rome2'],
    ]);
    expect(result).toMatchObject({
      ok: false,
      reason: 'refused',
      message: "“41x” isn't a number. age reads numbers like 1234.5.",
    });
  });

  it('refuses a block whose rows would pass 20,000, and accepts one that ends exactly at 20,000', () => {
    const rows = (count: number) => Array.from({ length: count }, (_, i) => [`n${i}`]);
    expect(setCells(people, { row: 3, column: 'name' }, rows(20_000))).toMatchObject({
      ok: false,
      reason: 'refused',
      message:
        'These rows would exceed the 20,000-row limit. Delete rows to make room, then try again.',
    });
    const exact = setCells(people, { row: 3, column: 'name' }, rows(19_997));
    if (!exact.ok) throw new Error(exact.message);
    expect(exact.project.source).toHaveLength(20_000);
  });

  it('refuses a block that starts in the row identity column', () => {
    expect(setCells(people, { row: 0, column: '_rowId' }, [['9', '8']])).toMatchObject({
      ok: false,
      reason: 'refused',
      message: 'This column is set by the import and can’t be edited. Edit another column instead.',
    });
  });
});

const ranking = newProject(
  structuredClone(referencePatterns.find(({ id }) => id === 'ranking')!.spec),
);

describe('editing a visible key', () => {
  it('refuses a duplicate visible key', () => {
    const before = structuredClone(ranking);
    expect(setCells(ranking, { row: 0, column: 'country' }, [['China']])).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Another row already uses “China”. Each country must be different.',
    });
    expect(ranking).toEqual(before);
  });

  it("accepts a row's own key written back", () => {
    expect(
      setCells(ranking, { row: 0, column: 'country' }, [[String(ranking.source[0].country)]]),
    ).toEqual({
      ok: true,
      project: prepareProject(ranking, ranking.recipe),
      label: 'Edit country, row 1',
    });
  });

  it.each(['', '   '])('refuses an empty visible key %j without changing the project', (text) => {
    const before = structuredClone(ranking);
    expect(setCells(ranking, { row: 0, column: 'country' }, [[text]])).toEqual({
      ok: false,
      reason: 'refused',
      message: 'Each row needs a country. Enter one that no other row uses.',
    });
    expect(ranking).toEqual(before);
  });

  it('checks a pasted key swap against the final rows', () => {
    const source = ranking.source.map((row, index) =>
      index < 2 ? { ...row, country: ranking.source[1 - index].country } : row,
    );
    expect(
      setCells(ranking, { row: 0, column: 'country' }, [
        [String(source[0].country)],
        [String(source[1].country)],
      ]),
    ).toEqual({
      ok: true,
      project: prepareProject({ ...ranking, source }, ranking.recipe),
      label: 'Paste 2 cells',
    });
  });
});

it.each([
  ['China', 'Another row already uses “China”. Each Country name must be different.'],
  ['', 'Each row needs a Country name. Enter one that no other row uses.'],
])('uses the visible key label when refusing %j', (value, message) => {
  const project: StudioProject = {
    ...ranking,
    sourceFields: { country: { type: 'text', label: 'Country name' } },
  };
  const before = structuredClone(project);
  expect(setCells(project, { row: 0, column: 'country' }, [[value]])).toEqual({
    ok: false,
    reason: 'refused',
    message,
  });
  expect(project).toEqual(before);
});

it('refuses a duplicate dotted key with the full value quoted', () => {
  const project = prepareProject(
    {
      ...ranking,
      source: ranking.source.map((row, index) =>
        index === 1 ? { ...row, country: 'St. Louis' } : row,
      ),
    },
    ranking.recipe,
  );
  expect(setCells(project, { row: 0, column: 'country' }, [['St. Louis']])).toEqual({
    ok: false,
    reason: 'refused',
    message: 'Another row already uses “St. Louis”. Each country must be different.',
  });
});

it('refuses editing a column no longer in the table', () => {
  expect(setCells(people, { row: 0, column: 'Missing' }, [['value']])).toEqual({
    ok: false,
    reason: 'refused',
    message: '“Missing” is not in the table. Choose a column in the table to edit.',
  });
});
