/** A field that stops being a date drops the date type and format of its table columns. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { run } from '../../test/fixtures/operation-assertions';
import { countriesProject, countriesTable } from '../../test/table-fixtures';
import type { StudioProject } from '../project';
import type { OperationName } from './types';

const joined = { ref: 'column:joined' };

/** Applies `name` to `project`, failing the test with the refusal's message when it does not apply. */
function apply(project: StudioProject, name: OperationName, input: unknown): StudioProject {
  const result = run(project, name, input);
  if (!result.ok) throw new Error(result.message);
  return result.project;
}

/** The countries project with its Joined column formatted as `%b %Y`. */
function formattedJoined(): StudioProject {
  return apply(countriesProject(), 'tableColumn.setFormat', { ...joined, format: '%b %Y' });
}

function columnOf(project: StudioProject, key: string) {
  return (project.spec as TableSpec).columns.find((column) => column.key === key);
}

const PLAIN_JOINED = { key: 'joined', label: 'Joined', priority: 2 };

it('drops the date format and type when the field is read as text', () => {
  expect(columnOf(formattedJoined(), 'joined')).toEqual({
    ...PLAIN_JOINED,
    format: '%b %Y',
    type: 'temporal',
  });
  const text = apply(formattedJoined(), 'data.setColumnType', { column: 'joined', type: 'text' });
  expect(columnOf(text, 'joined')).toEqual(PLAIN_JOINED);
});

it('drops the date format and type when the field is read as numbers', () => {
  const numbers = apply(formattedJoined(), 'data.setColumnType', {
    column: 'joined',
    type: 'number',
    unreadable: 'empty',
  });
  expect(columnOf(numbers, 'joined')).toEqual(PLAIN_JOINED);
});

it('keeps the other columns as they were when a date field is read as text', () => {
  const formatted = apply(formattedJoined(), 'tableColumn.setFormat', {
    ref: 'column:population',
    format: ',.0f',
  });
  const text = apply(formatted, 'data.setColumnType', { column: 'joined', type: 'text' });
  expect((text.spec as TableSpec).columns).toEqual(
    (formatted.spec as TableSpec).columns.map((column) =>
      column.key === 'joined' ? PLAIN_JOINED : column,
    ),
  );
});

it('keeps the date format when the field is read as a date again', () => {
  const again = apply(formattedJoined(), 'data.setColumnType', { column: 'joined', type: 'date' });
  expect(columnOf(again, 'joined')).toEqual({ ...PLAIN_JOINED, format: '%b %Y', type: 'temporal' });
});

it('drops the date format and type kept for a hidden column', () => {
  const hidden = apply(formattedJoined(), 'tableColumn.hide', joined);
  expect(hidden.columns?.joined?.tableColumn).toEqual({
    label: 'Joined',
    priority: 2,
    format: '%b %Y',
    type: 'temporal',
  });
  const text = apply(hidden, 'data.setColumnType', { column: 'joined', type: 'text' });
  expect(text.columns?.joined?.tableColumn).toEqual({ label: 'Joined', priority: 2 });
  const shown = apply(text, 'table.showColumn', { field: 'joined' });
  expect((shown.spec as TableSpec).columns.at(-1)).toEqual(PLAIN_JOINED);
});

it('lets Automatic clear a stale date format from a text column', () => {
  const stale: StudioProject = {
    ...countriesProject(),
    spec: {
      ...countriesTable,
      columns: countriesTable.columns.map((column) =>
        column.key === 'country' ? { ...column, format: '%Y', type: 'temporal' } : column,
      ),
    },
  };
  const cleared = apply(stale, 'tableColumn.setFormat', { ref: 'column:country' });
  expect(columnOf(cleared, 'country')).toEqual(columnOf(countriesProject(), 'country'));
});

it('still refuses a number format on a text column', () => {
  expect(
    run(countriesProject(), 'tableColumn.setFormat', { ref: 'column:country', format: ',.0f' }),
  ).toMatchObject({ ok: false, reason: 'refused' });
});

it('clears the table spec column when the project keeps no source columns, and adds none', () => {
  const { sourceColumns: _, ...withoutSourceColumns } = formattedJoined();
  const text = apply(withoutSourceColumns, 'data.setColumnType', {
    column: 'joined',
    type: 'text',
  });
  expect(columnOf(text, 'joined')).toEqual(PLAIN_JOINED);
  expect(text.sourceColumns).toBeUndefined();
});

it('reads a grouped field as text when the project keeps no source columns', () => {
  const grouped = apply(countriesProject(), 'data.setSummary', {
    groupby: ['region'],
    field: 'population',
    op: 'count',
  });
  const { sourceColumns: _, ...withoutSourceColumns } = grouped;
  const text = apply(withoutSourceColumns, 'data.setColumnType', {
    column: 'region',
    type: 'text',
  });
  expect((text.spec as TableSpec).columns).toEqual((grouped.spec as TableSpec).columns);
  expect(text.sourceColumns).toBeUndefined();
});
