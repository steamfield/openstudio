import type { TableSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { run } from '../../test/fixtures/operation-assertions';
import { thrownBy } from '../../test/fixtures/thrown-and-frozen';
import type { ImportedData } from '../document';
import { ProjectFormatError } from '../errors';
import { tableProject } from '../new-chart';
import { parseProject, replaceSource, type StudioProject, serializeProject } from '../project';
import type { ColumnFormat } from '../reading/types';
import { checkColumnMeta } from './column-meta';
import type { ColumnMeta } from './types';

const TEXT: ColumnFormat = { type: 'text' };
const PLAIN_NUMBER: ColumnFormat = {
  type: 'number',
  number: { decimal: '.', group: '', prefix: '', suffix: '', parensNegative: false },
};
const DECIMAL_COMMA: ColumnFormat = {
  type: 'number',
  number: { decimal: ',', group: '', prefix: '', suffix: '', parensNegative: false },
};
const PERCENT: ColumnFormat = {
  type: 'number',
  number: { decimal: ',', group: '', prefix: '', suffix: ' %', parensNegative: false },
};

/** What reading "region,value,note" gave: a text, a number and a text column. */
const first: ImportedData = {
  key: '_rowId',
  fields: { region: 'text', value: 'number', note: 'text' },
  rows: [
    { _rowId: 'a', region: 'North', value: 10, note: 'estimate' },
    { _rowId: 'b', region: 'South', value: 20, note: null },
  ],
  columns: {
    region: { format: TEXT, importedAs: 'region' },
    value: { format: PLAIN_NUMBER, importedAs: 'value' },
    note: { format: TEXT, importedAs: 'note' },
  },
};

/** A replacement whose headings differ and whose amounts use a decimal comma. */
const second: ImportedData = {
  key: '_rowId',
  fields: { place: 'text', amount: 'number', remark: 'text' },
  rows: [
    { _rowId: 'c', place: 'East', amount: 1.5, remark: 'final' },
    { _rowId: 'd', place: 'West', amount: 2.25, remark: 'final' },
  ],
  columns: {
    place: { format: TEXT, importedAs: 'place' },
    amount: { format: DECIMAL_COMMA, importedAs: 'amount' },
    remark: { format: TEXT, importedAs: 'remark' },
  },
};
const mapping = { region: 'place', value: 'amount', note: 'remark' };

/** The first table with its note column hidden. */
function withHiddenNote(): StudioProject {
  const project = tableProject(first);
  // A column the table shows cannot be hidden, so the table leaves Note out first.
  const spec = project.spec as TableSpec;
  const withoutNote = {
    ...project,
    spec: { ...spec, columns: spec.columns.filter(({ key }) => key !== 'note') },
  };
  const result = run(withoutNote, 'data.setColumnHidden', { column: 'note', hidden: true });
  if (!result.ok) throw new Error(`Hiding note was refused: ${result.message}`);
  return result.project;
}

/** A project file whose `columns` field is `columns`. */
function fileWith(columns: Record<string, unknown>): string {
  return serializeProject({ ...tableProject(first), columns } as StudioProject);
}

describe('column metadata in the project', () => {
  it('a new table stores each column’s reading and marks percent columns', () => {
    const imported: ImportedData = {
      key: '_rowId',
      fields: { region: 'text', Rate: 'number' },
      rows: [{ _rowId: 'a', region: 'North', Rate: 4.4 }],
      columns: {
        region: { format: TEXT, importedAs: 'region' },
        Rate: { format: PERCENT, importedAs: 'Rate' },
      },
    };
    const project = tableProject(imported);
    expect(project.columns).toEqual(imported.columns);
    expect(project.sourceFields).toEqual({
      region: { type: 'text' },
      Rate: { type: 'number', representation: 'percent' },
      _rowId: { type: 'text', role: 'identity' },
    });
  });

  it('a replace stores the new readings under the project’s names and keeps hidden', () => {
    const result = run(withHiddenNote(), 'data.replaceData', { imported: second, mapping });
    if (!result.ok) throw new Error(result.message);
    expect(result.project.columns).toEqual({
      region: { format: TEXT, importedAs: 'region' },
      value: { format: DECIMAL_COMMA, importedAs: 'value' },
      note: { format: TEXT, importedAs: 'note', hidden: true },
    });
    expect(result.project.source).toEqual([
      { _rowId: 'c', region: 'East', value: 1.5, note: 'final' },
      { _rowId: 'd', region: 'West', value: 2.25, note: 'final' },
    ]);
  });

  it('a replace without readings behaves as before', () => {
    const { columns: _readings, ...plain } = second;
    const { columns: _metadata, ...project } = tableProject(first);
    const result = run(project, 'data.replaceData', { imported: plain, mapping });
    if (!result.ok) throw new Error(result.message);
    expect(result.project).toEqual(replaceSource(project, plain, mapping));
    expect(result.project).not.toHaveProperty('columns');
  });

  it('a project with column metadata round-trips byte for byte', () => {
    const text = serializeProject(withHiddenNote());
    expect(JSON.parse(text).columns).toEqual({
      region: { format: TEXT, importedAs: 'region' },
      value: { format: PLAIN_NUMBER, importedAs: 'value' },
      note: { format: TEXT, importedAs: 'note', hidden: true },
    });
    expect(serializeProject(parseProject(text))).toBe(text);
  });

  it.each<[string, ColumnMeta]>([
    ['a format of unknown type', { format: { type: 'currency' } as unknown as ColumnFormat }],
    [
      'a number format with a semicolon decimal',
      {
        format: {
          type: 'number',
          number: { decimal: ';', group: '', prefix: '', suffix: '', parensNegative: false },
        } as unknown as ColumnFormat,
      },
    ],
    [
      'a hidden total that is not a boolean',
      { tableColumn: { total: 'no' } } as unknown as ColumnMeta,
    ],
    ['a hidden flag that is not a boolean', { hidden: 'yes' } as unknown as ColumnMeta],
    [
      'a hidden table column that is a list',
      { tableColumn: [{ label: 'Rate' }] } as unknown as ColumnMeta,
    ],
    [
      'a hidden table column that carries a key',
      { tableColumn: { key: 'Other', label: 'Rate' } } as unknown as ColumnMeta,
    ],
    [
      'a hidden table column with a label that is not text',
      { tableColumn: { label: 7 } } as unknown as ColumnMeta,
    ],
  ])('refuses %s', (_name, entry) => {
    const error = thrownBy(() => parseProject(fileWith({ Rate: entry })));
    expect(error).toBeInstanceOf(ProjectFormatError);
    expect((error as Error).message).toBe('The column metadata for “Rate” is invalid.');
  });

  it('keeps unknown keys in an entry and entries for columns not in the source', () => {
    const columns = {
      region: { format: TEXT, importedAs: 'region', detection: { sampled: 2 } },
      retired: { format: PLAIN_NUMBER, hidden: true },
    };
    expect(() => checkColumnMeta(columns)).not.toThrow();
    expect(parseProject(fileWith(columns)).columns).toEqual(columns);
  });

  it('keeps a hidden table column’s settings as written', () => {
    const columns: Record<string, ColumnMeta> = {
      trend: { tableColumn: { label: 'Recent trend', sparkline: { type: 'line' }, priority: 2 } },
    };
    expect(parseProject(fileWith(columns)).columns).toEqual(columns);
  });
});

describe.each(['plain', 'shown', 'source'])('invalid %s table column total', (where) => {
  function refusal(key: unknown) {
    const project = tableProject(first);
    const columns = [{ key, total: 'false' }];
    const spec = { ...project.spec, columns };
    const value =
      where === 'plain'
        ? spec
        : where === 'shown'
          ? { ...project, spec }
          : { ...project, sourceColumns: columns };
    const error = thrownBy(() => parseProject(JSON.stringify(value)));
    expect(error).toBeInstanceOf(ProjectFormatError);
    return (error as Error).message;
  }

  it('names the column', () => {
    expect(refusal('value')).toBe('The total setting for “value” must be true or false.');
  });

  it('refuses the total without coercing an object key', () => {
    expect(refusal({ toString: 'bad' })).toBe('A column’s total setting must be true or false.');
  });
});
