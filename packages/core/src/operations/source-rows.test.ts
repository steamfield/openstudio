import { describe, expect, it } from 'vitest';
import { referencePatterns } from '../../samples/patterns';
import { after, counter } from '../../test/fixtures/broken-recipe';
import { expectBadInput } from '../../test/fixtures/operation-assertions';
import { importDelimited } from '../document';
import { tableProject } from '../new-chart';
import { newProject, prepareProject, type StudioProject } from '../project';
import { applyOperation } from './apply';
import type { OperationCall, OperationContext } from './types';

/** Identities new1, new2 and on for the rows an operation adds. */
function newIds(): OperationContext {
  let id = 0;
  return { now: () => 0, newId: () => `new${++id}` };
}

function apply(project: StudioProject, call: OperationCall) {
  const before = structuredClone(project);
  const result = applyOperation(project, call, newIds());
  expect(project).toEqual(before);
  return result;
}

function insert(project: StudioProject, at: number, count: number) {
  return apply(project, { name: 'data.insertRows', input: { at, count } });
}

function remove(project: StudioProject, rows: string[]) {
  return apply(project, { name: 'data.deleteRows', input: { rows } });
}

const STATES = ['Alabama', 'Alaska', 'Arizona', 'Arkansas', 'California', 'Colorado', 'Delaware'];
const RATES = ['3.1', '6.4', '4.0', '3.3', '5.2', '8.1*', '4.4'];
/** Seven states whose sixth rate is footnoted, so Rate is a text column with its odd value in row 6. */
const mixed = tableProject(
  importDelimited(
    ['State,Rate', ...STATES.map((state, i) => `${state},${RATES[i]}`)].join('\n'),
    counter(),
  ),
);
const ids = mixed.source.map((row) => String(row._rowId));

/** The row `insertRows` adds: empty in every column, with `id`. */
function emptyRow(id: string) {
  return { _rowId: id, State: null, Rate: null };
}

describe('data.insertRows', () => {
  it('adds one empty row at the index with a new identity and shifts the rows below it', () => {
    const source = [...mixed.source.slice(0, 5), emptyRow('new1'), ...mixed.source.slice(5)];
    expect(insert(mixed, 5, 1)).toEqual({
      ok: true,
      project: prepareProject({ ...mixed, source }, mixed.recipe),
      label: 'Add a row',
    });
  });

  it('keeps every row below an insert under its own identity, so the odd value moves from row 6 to row 7', () => {
    const result = insert(mixed, 5, 1);
    if (!result.ok) throw new Error(result.message);
    const { source } = result.project;
    expect(source.map((row) => row._rowId)).toEqual([...ids.slice(0, 5), 'new1', ...ids.slice(5)]);
    expect(source.findIndex((row) => row.Rate === '8.1*')).toBe(6);
    expect(source[6]).toEqual(mixed.source[5]);
  });

  it('adds several rows in order, each with its own identity, and labels the count', () => {
    const source = [...mixed.source, emptyRow('new1'), emptyRow('new2'), emptyRow('new3')];
    expect(insert(mixed, mixed.source.length, 3)).toEqual({
      ok: true,
      project: prepareProject({ ...mixed, source }, mixed.recipe),
      label: 'Add 3 rows',
    });
  });

  it('refuses rows that would pass 20,000 and accepts the one that reaches it', () => {
    const rows = Array.from({ length: 19_999 }, (_, i) => `r${i},${i}`);
    const nearlyFull = tableProject(importDelimited(['name,n', ...rows].join('\n'), counter()));
    expect(insert(nearlyFull, 0, 2)).toMatchObject({
      ok: false,
      reason: 'refused',
      message:
        'These rows would exceed the 20,000-row limit. Delete rows to make room, then try again.',
    });
    const exact = insert(nearlyFull, 0, 1);
    if (!exact.ok) throw new Error(exact.message);
    expect(exact.project.source).toHaveLength(20_000);
  });

  it.each([
    ['no rows', 0],
    ['more than 1,000 rows', 1001],
  ])('refuses %s as input naming the count', (_, count) => {
    expectBadInput(mixed, 'data.insertRows', { at: 0, count }, 'count');
  });
});

describe('data.deleteRows', () => {
  it('removes the row with that identity and names it by its row number', () => {
    const source = mixed.source.filter((row) => row._rowId !== ids[3]);
    expect(remove(mixed, [ids[3]])).toEqual({
      ok: true,
      project: prepareProject({ ...mixed, source }, mixed.recipe),
      label: 'Delete row 4',
    });
  });

  it('removes several rows at once and labels the count', () => {
    const gone = new Set([ids[1], ids[2], ids[5]]);
    const source = mixed.source.filter((row) => !gone.has(String(row._rowId)));
    expect(remove(mixed, [ids[1], ids[2], ids[5]])).toEqual({
      ok: true,
      project: prepareProject({ ...mixed, source }, mixed.recipe),
      label: 'Delete 3 rows',
    });
  });

  it('removes the odd value with its row, so a column that was mixed has no unread value left', () => {
    const result = remove(mixed, [ids[5]]);
    if (!result.ok) throw new Error(result.message);
    expect(result.project.source.some((row) => row.Rate === '8.1*')).toBe(false);
  });

  it('refuses to delete every row', () => {
    expect(remove(mixed, ids)).toMatchObject({
      ok: false,
      reason: 'refused',
      message: 'A table needs at least one row. Clear the cells instead.',
    });
  });

  it('refuses a stale row without exposing its identity and changes nothing', () => {
    expect(remove(mixed, [ids[0], 'missing'])).toMatchObject({
      ok: false,
      reason: 'refused',
      message: 'That row is no longer in the table. Select a row in the table and try again.',
    });
  });

  it('refuses an empty list of rows as input naming the field', () => {
    expectBadInput(mixed, 'data.deleteRows', { rows: [] }, 'rows');
  });
});

describe('inserting and deleting together', () => {
  it('deleting the rows an insert added gives back the original source', () => {
    const inserted = insert(mixed, 2, 2);
    if (!inserted.ok) throw new Error(inserted.message);
    const removed = remove(inserted.project, ['new1', 'new2']);
    if (!removed.ok) throw new Error(removed.message);
    expect(removed.project).toEqual(mixed);
  });
});

it('a paste across a visible key column writes it', () => {
  const project = newProject(
    structuredClone(referencePatterns.find(({ id }) => id === 'ranking')!.spec),
  );
  const source = [
    { ...project.source[0], country: 'Canada', population: 40_000_000 },
    ...project.source.slice(1),
  ];
  expect(
    apply(project, {
      name: 'data.setCells',
      input: { start: { row: 0, column: 'country' }, cells: [['Canada', '40000000']] },
    }),
  ).toEqual({
    ok: true,
    project: prepareProject({ ...project, source }, project.recipe),
    label: 'Paste 2 cells',
  });
});

it('a paste past a visible key adds hidden identities without changing the chart key', () => {
  const project = newProject(
    structuredClone(referencePatterns.find(({ id }) => id === 'ranking')!.spec),
  );
  const source = [
    ...project.source.map((row, index) => ({ _rowId: `new${index + 1}`, ...row })),
    { _rowId: 'new11', country: 'Canada', population: 40_000_000 },
  ];
  const expected = prepareProject(
    {
      ...project,
      source,
      sourceFields: { ...project.sourceFields, _rowId: { type: 'text', role: 'identity' } },
    },
    project.recipe,
  );
  const result = apply(project, {
    name: 'data.setCells',
    input: { start: { row: 10, column: 'country' }, cells: [['Canada', '40000000']] },
  });
  expect(result).toEqual({ ok: true, project: expected, label: 'Paste 2 cells' });
  if (!result.ok) throw new Error(result.message);
  expect(remove(result.project, ['new11'])).toEqual({
    ok: true,
    project: prepareProject({ ...expected, source: source.slice(0, -1) }, expected.recipe),
    label: 'Delete row 11',
  });
});

it('refuses adding rows beyond the table and names the next available row', () => {
  expect(insert(mixed, 9, 1)).toEqual({
    ok: false,
    reason: 'refused',
    message: 'Rows can’t be added beyond the end of the table. Add them at row 8 or earlier.',
  });
});

it('adds two unfinished bars with separate identities in one step', () => {
  const bars = after(
    tableProject(importDelimited('State,Rate\nOhio,5\nIowa,3', counter())),
    'chartType.choose',
    { type: 'bar', assignment: { labels: ['State'], values: ['Rate'] } },
  );
  const source = [...bars.source, emptyRow('new1'), emptyRow('new2')];
  expect(insert(bars, 2, 2)).toEqual({
    ok: true,
    label: 'Add 2 rows',
    project: { ...bars, source, spec: { ...bars.spec, data: source } },
  });
});
