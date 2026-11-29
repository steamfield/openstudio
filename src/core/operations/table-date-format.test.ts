import type { TableSpec } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { expectEdit, run } from '../../test/fixtures/operation-assertions';
import { countriesProject, countriesTable } from '../../test/table-fixtures';
import { updateSpec } from '../project';

const joined = { ref: 'column:joined' };
const plainJoined = { key: 'joined', label: 'Joined', priority: 2 } as const;

/** The countries project with its Joined column replaced by `column`. */
function withJoined(column: TableSpec['columns'][number]) {
  const columns = countriesTable.columns.map((each) => (each.key === 'joined' ? column : each));
  return updateSpec(countriesProject(), { ...countriesTable, columns });
}

it('writes a date format and the temporal type on a date column', () => {
  expectEdit(
    countriesProject(),
    { name: 'tableColumn.setFormat', input: { ...joined, format: '%b %Y' } },
    withJoined({ ...plainJoined, format: '%b %Y', type: 'temporal' }),
    'Set the Joined column format to “%b %Y”',
  );
});

it('accepts any text with a date directive as a date format', () => {
  expectEdit(
    countriesProject(),
    { name: 'tableColumn.setFormat', input: { ...joined, format: 'Week %U of %Y' } },
    withJoined({ ...plainJoined, format: 'Week %U of %Y', type: 'temporal' }),
    'Set the Joined column format to “Week %U of %Y”',
  );
});

it('removes both the format and the temporal type for Automatic', () => {
  const formatted = withJoined({ ...plainJoined, format: '%Y', type: 'temporal' });
  expectEdit(
    formatted,
    { name: 'tableColumn.setFormat', input: joined },
    countriesProject(),
    'Use the automatic format for the Joined column',
  );
});

it('refuses a number format on a date column as input, naming the format', () => {
  expect(run(countriesProject(), 'tableColumn.setFormat', { ...joined, format: ',.0f' })).toEqual({
    ok: false,
    reason: 'input',
    message: '“format” cannot use “,.0f” for dates. Choose a date format or use Automatic.',
  });
});

it('refuses text with no date directive on a date column', () => {
  expect(
    run(countriesProject(), 'tableColumn.setFormat', { ...joined, format: 'March' }),
  ).toMatchObject({ ok: false, reason: 'input' });
});

it('refuses a date format on a number column as input, naming the format', () => {
  expect(
    run(countriesProject(), 'tableColumn.setFormat', {
      ref: 'column:population',
      format: '%b %Y',
    }),
  ).toEqual({
    ok: false,
    reason: 'input',
    message: '“format” cannot use “%b %Y”. Choose a number format or use Automatic.',
  });
});

it('refuses any format on a text column', () => {
  expect(
    run(countriesProject(), 'tableColumn.setFormat', { ref: 'column:country', format: '%Y' }),
  ).toEqual({
    ok: false,
    reason: 'refused',
    message: 'The country column must contain numbers or dates to use this setting.',
  });
});
