/** Checks which saved targets and proposed heading edits the assistant can use. */
import { newProject } from '@openstudio/core/project';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { expect, it } from 'vitest';
import { targetProblem, targetRefusal } from './request-target';

const selected = { selected: 'column:Year' };
const rows = [{ Year: '2024', Income: 104828 }];
const project = newProject(tableSpec(rows));
const heading = {
  name: 'tableColumn.setHeading',
  input: { ref: 'column:Year', heading: 'Survey year' },
} as const;

it('refuses a withheld field without repeating its name', () => {
  expect(targetProblem(selected, { ...project, columns: { Year: { hidden: true } } })).toBe(
    'This column is private. Select another column or remove the selection.',
  );
});

it('requires a single shown field even if another heading still reads Year', () => {
  const replacement = newProject(tableSpec(rows, { columns: [{ key: 'Income', label: 'Year' }] }));
  const removed = newProject(tableSpec([{ Income: 104828 }], { columns: [{ key: 'Year' }] }));
  const repeated = newProject(tableSpec(rows, { columns: [{ key: 'Year' }, { key: 'Year' }] }));
  expect(
    [removed, replacement, repeated, project].map((table) => targetProblem(selected, table)),
  ).toEqual([
    'That column is no longer in the table. Select it again.',
    'That column is no longer in the table. Select it again.',
    'That field appears in more than one column. Select another column or remove the selection.',
    undefined,
  ]);
});

it('refuses a source rename with a column target but lets the request sort by it', () => {
  const rename = {
    name: 'data.renameColumn',
    input: { column: 'Year', name: 'Survey year' },
  } as const;
  const sort = {
    name: 'recipe.setSort',
    input: { by: [{ column: 'Year', direction: 'descending' }] },
  } as const;
  const refusal = 'Change only the selected column heading. Remove the selection to edit the data.';
  expect([
    targetRefusal(rename, selected),
    targetRefusal(sort, selected),
    targetRefusal(rename, undefined),
  ]).toEqual([refusal, undefined, undefined]);
});

it('matches a heading edit by field for both reference formats', () => {
  const refs = ['column:Year', { kind: 'column', field: 'Year' }, 'column:Income', 'column:'];
  const refusal = 'Choose the selected column for this heading change.';
  expect(
    refs.map((ref) => targetRefusal({ ...heading, input: { ...heading.input, ref } }, selected)),
  ).toEqual([
    undefined,
    undefined,
    refusal,
    '“ref” must name a chart reference, such as “chrome:title”.',
  ]);
});
