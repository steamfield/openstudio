/** Checks schema omissions and nested input boundaries against real operation parsers. */
import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import { operations } from '../../operations/registry';
import {
  type AnyOperationDef,
  OperationInputError,
  type OperationName,
} from '../../operations/types';
import { isPlainObject } from '../../project-format/fields';
import { STRUCTURE_GROUP } from './index';

function omissions(input: unknown): unknown[] {
  if (Array.isArray(input)) {
    return input.flatMap((value, index) =>
      omissions(value).map((omitted) => input.with(index, omitted)),
    );
  }
  if (!isPlainObject(input)) return [];
  return Object.entries(input).flatMap(([key, value]) => {
    const { [key]: _omitted, ...kept } = input;
    return [kept, ...omissions(value).map((omitted) => ({ ...input, [key]: omitted }))];
  });
}

function parserAccepts(definition: AnyOperationDef, input: unknown): boolean {
  try {
    definition.parse(input);
    return true;
  } catch (cause) {
    if (cause instanceof OperationInputError) return false;
    throw cause;
  }
}

function expectAgreement(name: OperationName, inputs: readonly unknown[]): void {
  const spec = STRUCTURE_GROUP[name];
  if (spec === undefined) throw new Error(`Missing tool spec for ${name}.`);
  const validate = new Ajv2020({ strict: true, allErrors: true }).compile(spec.input);
  expect(inputs.map((input) => Boolean(validate(input)))).toEqual(
    inputs.map((input) => parserAccepts(operations[name], input)),
  );
}

const column = { ref: 'column:Rate' };
const numberFormat = {
  type: 'number',
  number: { decimal: ',', group: '.', prefix: '', suffix: '%', parensNegative: true },
};
const comparison = { column: 'Rate', op: 'gte', value: '10' };
const note = { kind: 'text', axis: 'x', x: '2024', y: '10', text: 'Peak' };

const boundaries: { name: OperationName; inputs: unknown[] }[] = [
  {
    name: 'chartType.choose',
    inputs: [
      { type: 'custom' },
      { type: 'map' },
      { type: 'unknown' },
      { type: 'bar', assignment: { labels: [], values: ['Rate'] } },
      { type: 'bar', assignment: { values: [1] } },
    ],
  },
  {
    name: 'columns.set',
    inputs: [
      { role: 'values', columns: [] },
      { role: 'values', columns: ['Rate', 1] },
      { role: 'unknown', columns: [] },
    ],
  },
  {
    name: 'data.setColumnType',
    inputs: [
      { column: 'Rate', type: 'number', format: numberFormat },
      { column: 'Name', type: 'text', format: { type: 'text' } },
      { column: 'Rate', type: 'text', format: numberFormat },
      {
        column: 'Rate',
        type: 'number',
        format: { ...numberFormat, number: { ...numberFormat.number, decimal: ';' } },
      },
      { column: 'Date', type: 'date', format: { type: 'date', date: 'unknown' } },
      { column: 'Rate', type: 'number', unreadable: 'unknown' },
    ],
  },
  {
    name: 'data.setSummary',
    inputs: [
      { groupby: [], field: '', op: 'count' },
      { groupby: [1], field: 'Rate', op: 'sum' },
      { groupby: [], field: 'Rate', op: 'median' },
    ],
  },
  {
    name: 'recipe.setFilter',
    inputs: [
      { match: 'all', conditions: [comparison] },
      { match: 'all', conditions: Array.from({ length: 10 }, () => comparison) },
      { match: 'all', conditions: Array.from({ length: 11 }, () => comparison) },
      { match: 'all', conditions: [] },
      { match: 'any', conditions: [{ column: 'Region', op: 'oneOf', values: [] }] },
      { match: 'any', conditions: [{ column: 'Region', op: 'oneOf', values: [1] }] },
      { match: 'any', conditions: [{ column: 'Region', op: 'isNotEmpty' }] },
      { match: 'all', conditions: [{ ...comparison, op: 'unknown' }] },
      { match: 'all', conditions: [{ ...comparison, value: 10 }] },
    ],
  },
  {
    name: 'recipe.setSort',
    inputs: [
      { by: [] },
      { by: [{ column: 'Rate', direction: 'ascending' }] },
      { by: [{ column: 'Rate', direction: 'asc' }] },
      { by: [null] },
    ],
  },
  {
    name: 'recipe.moveStep',
    inputs: [
      { id: 'filter-1', to: -1.5 },
      { id: 'filter-1', to: 0 },
      { id: 'filter-1', to: null },
    ],
  },
  {
    name: 'recipe.stack',
    inputs: [
      { columns: [], key: '', value: '', owner: 'columns' },
      { columns: ['A', 'A'], key: ' Series ', value: 'Value' },
      { columns: ['A', 1], key: 'Series', value: 'Value' },
      { columns: [], key: '', value: '', owner: 'unknown' },
    ],
  },
  {
    name: 'table.setRowsPerPage',
    inputs: [0, 1, Number.MAX_SAFE_INTEGER, -1, 0.5, Number.MAX_SAFE_INTEGER + 1].map(
      (rowsPerPage) => ({ rowsPerPage }),
    ),
  },
  {
    name: 'table.setSort',
    inputs: [
      { column: null },
      { column: 'Rate', direction: 'asc' },
      { column: 'Rate', direction: 'ascending' },
      { column: 'Rate' },
    ],
  },
  {
    name: 'tableColumn.setWidth',
    inputs: [null, 60, 800, 59, 801, 60.5].map((width) => ({ ...column, width })),
  },
  {
    name: 'tableColumn.move',
    inputs: [
      ...[0, Number.MAX_SAFE_INTEGER, -1, 0.5, Number.MAX_SAFE_INTEGER + 1].map((to) => ({
        ...column,
        to,
      })),
      { ref: 'column:Rate:annual\nnet', to: 0, columnIndex: 0 },
      { ...column, to: 0, columnIndex: -1 },
      { ...column, to: 0, columnIndex: 0.5 },
      { ...column, to: 0, columnIndex: Number.MAX_SAFE_INTEGER + 1 },
      { ref: 'column:', to: 0 },
      { ref: 'annotation:note-1', to: 0 },
      { ref: { kind: 'column', field: '' }, to: 0 },
      { ref: { kind: 'column', field: 1 }, to: 0 },
    ],
  },
  {
    name: 'annotation.add',
    inputs: [
      { draft: note },
      { draft: { ...note, kind: 'refline', text: '' } },
      { draft: { ...note, kind: 'range', start: '2020', end: '2024' } },
      { draft: { ...note, kind: 'range' } },
      { draft: { ...note, kind: 'unknown' } },
      { draft: { ...note, x: 2024 } },
    ],
  },
  {
    name: 'annotation.update',
    inputs: [
      { ref: 'annotation:note:1\npeak', changes: { text: '' } },
      {
        ref: { kind: 'annotation', id: 'note-1' },
        changes: {
          label: '',
          phone: 'notes',
          connector: true,
          x1: '0',
          x2: '1',
          y1: '2',
          y2: '3',
          x: '0',
          y: '1',
        },
      },
      { ref: 'annotation:', changes: { text: 'Peak' } },
      { ref: 'column:Rate', changes: { text: 'Peak' } },
      { ref: { kind: 'annotation', id: '' }, changes: { text: 'Peak' } },
      ...[{}, { text: 1 }, { phone: 'unknown' }, { connector: 1 }].map((changes) => ({
        ref: 'annotation:note-1',
        changes,
      })),
    ],
  },
  {
    name: 'tooltip.set',
    inputs: [
      { fields: [] },
      { fields: [{ field: 'Rate', title: '', format: '' }] },
      { fields: [{ field: 'Rate', title: 1 }] },
      { fields: [{ field: 'Rate', format: null }] },
      { fields: [null] },
    ],
  },
];

describe('structure schema regressions', () => {
  for (const definition of Object.values(operations)) {
    const spec = STRUCTURE_GROUP[definition.name];
    if (spec === undefined) continue;
    const missingFields = spec.examples.accepted.flatMap(omissions);
    if (missingFields.length === 0) continue;
    it(`${definition.name}: missing fields agree with the parser at every depth`, () => {
      expectAgreement(definition.name, missingFields);
    });
  }

  for (const { name, inputs } of boundaries) {
    it(`${name}: nested values and boundaries agree with the parser`, () => {
      expectAgreement(name, inputs);
    });
  }
});
